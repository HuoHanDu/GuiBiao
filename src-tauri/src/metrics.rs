//! 系统指标采集（给"自定义状态栏格子"用）。
//!
//! 为什么放在内核：WebView 里的 JS 拿不到 CPU / 内存 / 网卡计数器，
//! 这些必须由 Rust 侧读系统 API。**卡片和前端只拿到数字，不执行任何系统调用。**
//!
//! 设计取舍：
//! - CPU 与网速都是**增量**（两次采样相减），所以这里保存上一帧样本；
//! - 只在窗口真的需要时才调用（前端按需轮询），不做常驻后台线程；
//! - 只读、无副作用，不需要令牌之外的额外权限。

use std::sync::Mutex;
use std::time::Instant;

/// 一次采样的结果（给前端）。
#[derive(Clone, Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
  /// CPU 占用百分比（0–100）
  pub cpu_percent: f64,
  /// 内存占用百分比（0–100）
  pub mem_percent: f64,
  /// 已用内存（字节）
  pub mem_used_bytes: u64,
  /// 物理内存总量（字节）
  pub mem_total_bytes: u64,
  /// 下行速率（字节/秒）
  pub net_rx_per_sec: f64,
  /// 上行速率（字节/秒）
  pub net_tx_per_sec: f64,
  /// 系统盘剩余空间（字节）
  pub disk_free_bytes: u64,
  /// 系统盘总容量（字节）
  pub disk_total_bytes: u64,
  /// 开机时长（秒）
  pub uptime_seconds: u64,
  /// 自上次采样以来经过的毫秒数（前端可用来判断样本是否新鲜）
  pub sample_ms: u64,
}

/// 上一次的"累计计数器"：用来做差分。
#[derive(Default)]
struct Previous {
  /// CPU：空闲 / 内核 / 用户 累计时间（100ns 单位）
  idle: u64,
  kernel: u64,
  user: u64,
  /// 网卡：累计收发字节
  rx: u64,
  tx: u64,
  /// 上次采样时刻
  at: Option<Instant>,
}

/// 指标状态：全局一个（保存上一帧样本）。
pub struct MetricsState {
  previous: Mutex<Previous>,
}

impl Default for MetricsState {
  fn default() -> Self {
    Self {
      previous: Mutex::new(Previous::default()),
    }
  }
}

impl MetricsState {
  /// 采一次。第一次调用时 CPU 与网速会是 0（没有上一帧可比）。
  pub fn sample(&self) -> SystemMetrics {
    let mut metrics = SystemMetrics::default();
    fill_memory(&mut metrics);
    fill_disk(&mut metrics);
    fill_uptime(&mut metrics);

    let now = Instant::now();
    let mut previous = self.previous.lock().expect("指标锁被毒化");

    // ── CPU ─────────────────────────────────────────────
    if let Some((idle, kernel, user)) = cpu_times() {
      if let (Some(prev_at), true) = (previous.at, previous.idle + previous.kernel + previous.user > 0)
      {
        let _ = prev_at;
        let idle_delta = idle.saturating_sub(previous.idle) as f64;
        let kernel_delta = kernel.saturating_sub(previous.kernel) as f64;
        let user_delta = user.saturating_sub(previous.user) as f64;
        // kernel 时间包含 idle，所以要减掉
        let total = kernel_delta + user_delta;
        if total > 0.0 {
          metrics.cpu_percent = ((total - idle_delta) / total * 100.0).clamp(0.0, 100.0);
        }
      }
      previous.idle = idle;
      previous.kernel = kernel;
      previous.user = user;
    }

    // ── 网卡 ────────────────────────────────────────────
    if let Some((rx, tx)) = net_counters() {
      if let Some(prev_at) = previous.at {
        let seconds = prev_at.elapsed().as_secs_f64();
        if seconds > 0.05 {
          metrics.net_rx_per_sec = (rx.saturating_sub(previous.rx)) as f64 / seconds;
          metrics.net_tx_per_sec = (tx.saturating_sub(previous.tx)) as f64 / seconds;
        }
      }
      previous.rx = rx;
      previous.tx = tx;
    }

    metrics.sample_ms = previous.at.map(|at| at.elapsed().as_millis() as u64).unwrap_or(0);
    previous.at = Some(now);
    metrics
  }
}

/// 物理内存（GlobalMemoryStatusEx）。
fn fill_memory(metrics: &mut SystemMetrics) {
  #[cfg(windows)]
  unsafe {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status = MEMORYSTATUSEX {
      dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
      ..Default::default()
    };
    if GlobalMemoryStatusEx(&mut status).is_ok() {
      metrics.mem_percent = status.dwMemoryLoad as f64;
      metrics.mem_total_bytes = status.ullTotalPhys;
      metrics.mem_used_bytes = status.ullTotalPhys.saturating_sub(status.ullAvailPhys);
    }
  }
}

/// CPU 累计时间（GetSystemTimes，单位 100ns）。
fn cpu_times() -> Option<(u64, u64, u64)> {
  #[cfg(windows)]
  unsafe {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::GetSystemTimes;
    let mut idle = FILETIME::default();
    let mut kernel = FILETIME::default();
    let mut user = FILETIME::default();
    if GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)).is_err() {
      return None;
    }
    Some((to_u64(idle), to_u64(kernel), to_u64(user)))
  }
  #[cfg(not(windows))]
  {
    None
  }
}

#[cfg(windows)]
fn to_u64(time: windows::Win32::Foundation::FILETIME) -> u64 {
  ((time.dwHighDateTime as u64) << 32) | time.dwLowDateTime as u64
}

/// 所有"在跑"的物理网卡累计收/发字节（getifaddrs 太重，用 IpHelper 的表）。
fn net_counters() -> Option<(u64, u64)> {
  #[cfg(windows)]
  unsafe {
    use windows::Win32::NetworkManagement::IpHelper::
      {FreeMibTable, GetIfTable2, IF_TYPE_SOFTWARE_LOOPBACK, MIB_IF_TABLE2};
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;

    let mut table: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    if GetIfTable2(&mut table).is_err() || table.is_null() {
      return None;
    }
    let mut rx = 0u64;
    let mut tx = 0u64;
    let rows = (*table).Table.as_ptr();
    for index in 0..(*table).NumEntries as usize {
      let row = &*rows.add(index);
      // 只算真正在工作的以太网/WiFi；跳过回环与各种虚拟隧道
      if row.OperStatus != IfOperStatusUp {
        continue;
      }
      if row.Type == IF_TYPE_SOFTWARE_LOOPBACK {
        continue;
      }
      rx = rx.saturating_add(row.InOctets);
      tx = tx.saturating_add(row.OutOctets);
    }
    FreeMibTable(table as *const core::ffi::c_void);
    Some((rx, tx))
  }
  #[cfg(not(windows))]
  {
    None
  }
}

/// 系统盘（C:）容量与剩余（GetDiskFreeSpaceExW）。
fn fill_disk(metrics: &mut SystemMetrics) {
  #[cfg(windows)]
  unsafe {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let mut free = 0u64;
    let mut total = 0u64;
    if GetDiskFreeSpaceExW(&HSTRING::from("C:\\"), Some(&mut free), Some(&mut total), None).is_ok() {
      metrics.disk_free_bytes = free;
      metrics.disk_total_bytes = total;
    }
  }
}

/// 开机时长（GetTickCount64，毫秒 → 秒）。
fn fill_uptime(metrics: &mut SystemMetrics) {
  #[cfg(windows)]
  unsafe {
    use windows::Win32::System::SystemInformation::GetTickCount64;
    metrics.uptime_seconds = GetTickCount64() / 1000;
  }
}
