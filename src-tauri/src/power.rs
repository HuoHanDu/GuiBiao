//! 电源 / 电池 / 网络状态。
//!
//! 为什么放在内核：WebView 里的 JS 读不到电源状态和路由表，这些必须走系统 API。
//! **只读、无副作用**，不需要令牌之外的额外权限（和 metrics.rs 一样）。
//!
//! 设计取舍：
//! - 电源/电池用 `GetSystemPowerStatus`，一次调用拿全（充电、百分比、剩余时间）；
//! - 「网络」用一次 UDP `connect` 做**路由探测**（不发送任何包）：有默认路由就算在线，
//!   局域网通但没外网时也会显示在线——这是刻意的取舍，状态栏只回答"网卡有没有路"，
//!   真要"外网可达"得做 HTTP 探测，那会有副作用（发请求），不该在状态栏每秒做。

use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

/// 一次读到的电源与网络状态（给前端）。
#[derive(Clone, Debug, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerStatus {
  /// 是否接着交流电（true = 插着电源）
  pub ac_online: bool,
  /// 电池百分比；台式机没有电池时为 None
  pub battery_percent: Option<u8>,
  /// 是否正在充电
  pub charging: bool,
  /// 剩余可用分钟；未知为 None
  pub battery_minutes: Option<u32>,
  /// 是否有默认路由（见文件头的取舍说明）
  pub network_online: bool,
}

/// 读一次。失败时返回 Default（ac_online=false 等），前端按"未知"显示即可。
pub fn read() -> PowerStatus {
  let mut status = PowerStatus {
    network_online: probe_network(),
    ..Default::default()
  };

  let mut raw = SYSTEM_POWER_STATUS::default();
  if unsafe { GetSystemPowerStatus(&mut raw) }.is_ok() {
    // ACLineStatus: 0 电池、1 交流电、255 未知；未知时按"接着电"处理，避免误报断电
    status.ac_online = raw.ACLineStatus != 0;
    // BatteryFlag 的 bit 3 (0x08) = 正在充电；128 = 没有电池
    let has_battery = raw.BatteryFlag & 0x80 == 0;
    status.charging = raw.BatteryFlag & 0x08 != 0;
    if has_battery && raw.BatteryLifePercent != 255 {
      status.battery_percent = Some(raw.BatteryLifePercent.min(100));
    }
    // BatteryLifeTime: 秒；u32::MAX 表示未知
    if has_battery && raw.BatteryLifeTime != u32::MAX {
      status.battery_minutes = Some(raw.BatteryLifeTime / 60);
    }
  }

  status
}

/// 有没有默认路由。UDP `connect` 只查路由表、不发包，开销可以忽略。
fn probe_network() -> bool {
  std::net::UdpSocket::bind("0.0.0.0:0")
    .and_then(|socket| socket.connect("223.5.5.5:53"))
    .is_ok()
}
