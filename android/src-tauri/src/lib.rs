use std::{
    collections::BTreeSet,
    net::{Ipv4Addr, UdpSocket},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{plugin::PluginHandle, Manager, State, Wry};

struct Shell(PluginHandle<Wry>);
struct Http(reqwest::Client);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Probe {
    latency_ms: u64,
    name: Option<String>,
    platform: Option<String>,
    displays: Vec<Value>,
    lan: Vec<Value>,
    needs_code: bool,
}

/// Asks a computer for its status. `Err` holds a short reason: dns, timeout, refused or failed.
#[tauri::command]
async fn probe(http: State<'_, Http>, origin: String) -> Result<Probe, &'static str> {
    let started = Instant::now();
    let response = http
        .0
        .get(format!("{origin}/api/status"))
        .send()
        .await
        .map_err(reason)?;
    let latency_ms = started.elapsed().as_millis() as u64;
    let needs_code = response.status().as_u16() == 401;
    if !response.status().is_success() && !needs_code {
        return Err("failed");
    }
    let status: Value = response.json().await.unwrap_or(Value::Null);
    let text = |key: &str| status[key].as_str().map(str::to_owned);
    let list = |key: &str| status[key].as_array().cloned().unwrap_or_default();
    if !needs_code && !status["displays"].is_array() {
        return Err("failed");
    }
    Ok(Probe {
        latency_ms,
        name: text("name"),
        platform: text("platform"),
        displays: list("displays"),
        lan: list("lan"),
        needs_code,
    })
}

/// Asks a saved computer which other computers on its tailnet run TailRemote.
#[tauri::command]
async fn peers(http: State<'_, Http>, origin: String) -> Result<Vec<Value>, &'static str> {
    let response = http
        .0
        .get(format!("{origin}/api/peers"))
        .send()
        .await
        .map_err(reason)?;
    if !response.status().is_success() {
        return Err("failed");
    }
    response.json().await.map_err(reason)
}

fn reason(error: reqwest::Error) -> &'static str {
    let mut detail = String::new();
    let mut source: Option<&dyn std::error::Error> = Some(&error);
    while let Some(next) = source {
        detail.push_str(&next.to_string().to_lowercase());
        source = next.source();
    }
    if detail.contains("dns") || detail.contains("lookup") {
        "dns"
    } else if error.is_timeout() {
        "timeout"
    } else if detail.contains("refused") {
        "refused"
    } else {
        "failed"
    }
}

#[derive(Deserialize)]
struct Lan {
    mac: String,
    broadcast: String,
}

/// Sends Wake-on-LAN packets. They only reach a computer on the same local network.
#[tauri::command]
fn wake(lan: Vec<Lan>) -> Result<(), String> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
    socket.set_broadcast(true).map_err(|e| e.to_string())?;
    let mut sent = false;
    for target in &lan {
        let Some(packet) = magic_packet(&target.mac) else { continue };
        let mut addresses = BTreeSet::from([Ipv4Addr::BROADCAST]);
        addresses.extend(target.broadcast.parse::<Ipv4Addr>());
        for address in addresses {
            for _ in 0..3 {
                sent |= socket.send_to(&packet, (address, 9)).is_ok();
            }
        }
    }
    if sent { Ok(()) } else { Err("unreachable".into()) }
}

fn magic_packet(mac: &str) -> Option<Vec<u8>> {
    let bytes = mac
        .split([':', '-'])
        .map(|part| u8::from_str_radix(part, 16).ok())
        .collect::<Option<Vec<u8>>>()
        .filter(|bytes| bytes.len() == 6)?;
    let mut packet = vec![0xff; 6];
    packet.extend(bytes.repeat(16));
    Some(packet)
}

/// Forwards to `ShellPlugin.kt`: configure, network, openTailscale, scan, openScannerSettings and takePending.
#[tauri::command]
async fn shell(shell: State<'_, Shell>, action: String, payload: Option<Value>) -> Result<Value, String> {
    if !["configure", "network", "openTailscale", "scan", "openScannerSettings", "takePending"].contains(&action.as_str()) {
        return Err("unknown action".into());
    }
    shell
        .0
        .run_mobile_plugin_async(&action, payload.unwrap_or_else(|| Value::Object(Default::default())))
        .await
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("HTTP client");
    tauri::Builder::default()
        .manage(Http(http))
        .plugin(
            tauri::plugin::Builder::<Wry>::new("shell")
                .setup(|app, api| {
                    app.manage(Shell(api.register_android_plugin("com.hexxt.tailremote", "ShellPlugin")?));
                    Ok(())
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![probe, peers, wake, shell])
        .run(tauri::generate_context!())
        .expect("error while running TailRemote");
}

#[cfg(test)]
mod tests {
    use super::magic_packet;

    #[test]
    fn magic_packet_repeats_the_address() {
        let packet = magic_packet("0a:1b:2c:3d:4e:5f").unwrap();
        assert_eq!(packet.len(), 102);
        assert_eq!(&packet[..6], &[0xff; 6]);
        assert_eq!(&packet[96..], &[0x0a, 0x1b, 0x2c, 0x3d, 0x4e, 0x5f]);
        assert!(magic_packet("0a:1b:2c").is_none());
        assert!(magic_packet("not-a-mac").is_none());
    }
}
