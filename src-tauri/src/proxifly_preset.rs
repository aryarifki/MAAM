use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const PROXIFLY_CDN_URL: &str =
  "https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/protocols/socks5/data.json";
const PROXIFLY_RAW_URL: &str =
  "https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/socks5/data.json";
const BROWSER_USER_AGENT: &str =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxiflyCountryCount {
  pub code: String,
  pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxiflyPresetResponse {
  pub source_url: String,
  pub proxies: Vec<String>,
  pub total_available: usize,
  pub matched_count: usize,
  pub countries: Vec<ProxiflyCountryCount>,
  pub fetched_at_ms: u64,
}

#[derive(Debug, Deserialize)]
struct RawGeo {
  country: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawProxiflyEntry {
  proxy: Option<String>,
  ip: Option<String>,
  port: Option<u16>,
  score: Option<i64>,
  geolocation: Option<RawGeo>,
}

fn now_ms() -> u64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as u64)
    .unwrap_or(0)
}

fn build_http_client(
  resolve_override: Option<(&str, IpAddr, u16)>,
) -> Result<reqwest::Client, String> {
  let mut builder = reqwest::Client::builder()
    .http1_only()
    .connect_timeout(Duration::from_secs(5))
    .read_timeout(Duration::from_secs(8))
    .timeout(Duration::from_secs(12))
    .no_proxy()
    .user_agent(BROWSER_USER_AGENT);
  if let Some((host, ip, port)) = resolve_override {
    builder = builder.resolve(host, SocketAddr::new(ip, port));
  }
  builder
    .build()
    .map_err(|e| format!("Gagal membuat HTTP client: {e}"))
}

async fn resolve_host_via_doh_ip(host: &str) -> Option<IpAddr> {
  let client = reqwest::Client::builder()
    .connect_timeout(Duration::from_secs(4))
    .timeout(Duration::from_secs(6))
    .no_proxy()
    .user_agent(BROWSER_USER_AGENT)
    .build()
    .ok()?;
  for doh_url in [
    format!("https://1.1.1.1/dns-query?name={host}&type=A"),
    format!("https://8.8.8.8/resolve?name={host}&type=A"),
  ] {
    let Ok(Ok(resp)) = tokio::time::timeout(
      Duration::from_secs(6),
      client
        .get(&doh_url)
        .header("Accept", "application/dns-json")
        .send(),
    )
    .await
    else {
      continue;
    };
    if !resp.status().is_success() {
      continue;
    }
    let Ok(val) = resp.json::<serde_json::Value>().await else {
      continue;
    };
    if let Some(answers) = val.get("Answer").and_then(|v| v.as_array()) {
      for ans in answers {
        if ans.get("type").and_then(|t| t.as_u64()) == Some(1) {
          if let Some(data) = ans.get("data").and_then(|d| d.as_str()) {
            if let Ok(ip) = data.trim().parse::<IpAddr>() {
              return Some(ip);
            }
          }
        }
      }
    }
  }
  None
}

async fn send_and_read_text(client: &reqwest::Client, url: &str) -> Result<String, String> {
  let resp = tokio::time::timeout(Duration::from_secs(8), client.get(url).send())
    .await
    .map_err(|_| format!("Timeout menghubungi {url}"))?
    .map_err(|e| format!("Gagal terhubung ke {url}: {e}"))?;
  let status = resp.status();
  if !status.is_success() {
    return Err(format!("Server {url} mengembalikan HTTP {status}"));
  }
  tokio::time::timeout(Duration::from_secs(8), resp.text())
    .await
    .map_err(|_| format!("Timeout membaca respons {url}"))?
    .map_err(|e| format!("Gagal membaca respons {url}: {e}"))
}

async fn http_get_with_doh(url: &str) -> Result<String, String> {
  let client = build_http_client(None)?;
  match send_and_read_text(&client, url).await {
    Ok(text) => Ok(text),
    Err(first_err) => {
      if let Ok(parsed) = url::Url::parse(url) {
        if let Some(host) = parsed.host_str() {
          let port = parsed.port_or_known_default().unwrap_or(443);
          if let Some(ip) = resolve_host_via_doh_ip(host).await {
            if let Ok(doh_client) = build_http_client(Some((host, ip, port))) {
              if let Ok(text) = send_and_read_text(&doh_client, url).await {
                return Ok(text);
              }
            }
          }
        }
      }
      Err(first_err)
    }
  }
}

pub async fn fetch_proxifly_socks5(
  country: Option<String>,
  limit: Option<usize>,
) -> Result<ProxiflyPresetResponse, String> {
  match tokio::time::timeout(
    Duration::from_secs(18),
    fetch_proxifly_socks5_inner(country, limit),
  )
  .await
  {
    Ok(res) => res,
    Err(_) => Err("Sinkronisasi proxifly timeout (>18 detik). Periksa koneksi internet Anda.".to_string()),
  }
}

async fn fetch_proxifly_socks5_inner(
  country: Option<String>,
  limit: Option<usize>,
) -> Result<ProxiflyPresetResponse, String> {
  let (source_url, body) = match http_get_with_doh(PROXIFLY_CDN_URL).await {
    Ok(txt) => (PROXIFLY_CDN_URL.to_string(), txt),
    Err(cdn_err) => match http_get_with_doh(PROXIFLY_RAW_URL).await {
      Ok(txt) => (PROXIFLY_RAW_URL.to_string(), txt),
      Err(raw_err) => {
        return Err(format!(
          "Gagal mengambil daftar SOCKS5 proxifly (CDN: {cdn_err}; Raw: {raw_err})"
        ));
      }
    },
  };

  let entries: Vec<RawProxiflyEntry> = serde_json::from_str(&body)
    .map_err(|e| format!("Gagal mem-parsing JSON proxifly: {e}"))?;

  let filter_cc = country
    .map(|s| s.trim().to_ascii_uppercase())
    .filter(|s| !s.is_empty());
  let max_items = limit.unwrap_or(25).clamp(1, 100);

  let mut country_counts: HashMap<String, usize> = HashMap::new();
  let mut matched: Vec<(i64, String)> = Vec::new();
  let mut total_available = 0usize;

  for item in entries {
    let proxy_uri = if let Some(p) = item.proxy.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
      p.to_string()
    } else if let (Some(ip), Some(port)) = (item.ip.as_deref().map(str::trim), item.port) {
      if ip.is_empty() || port == 0 {
        continue;
      }
      format!("socks5://{ip}:{port}")
    } else {
      continue;
    };

    total_available += 1;
    let cc = item
      .geolocation
      .and_then(|g| g.country)
      .map(|s| s.trim().to_ascii_uppercase())
      .filter(|s| !s.is_empty())
      .unwrap_or_else(|| "ZZ".to_string());

    *country_counts.entry(cc.clone()).or_insert(0) += 1;

    if filter_cc.as_deref().is_none_or(|want| want == cc) {
      matched.push((item.score.unwrap_or(0), proxy_uri));
    }
  }

  matched.sort_by(|a, b| b.0.cmp(&a.0));
  let matched_count = matched.len();
  let proxies: Vec<String> = matched
    .into_iter()
    .take(max_items)
    .map(|(_, uri)| uri)
    .collect();

  let mut countries: Vec<ProxiflyCountryCount> = country_counts
    .into_iter()
    .map(|(code, count)| ProxiflyCountryCount { code, count })
    .collect();
  countries.sort_by(|a, b| {
    let a_rank = if a.code == "SG" { 2 } else if a.code == "US" { 1 } else { 0 };
    let b_rank = if b.code == "SG" { 2 } else if b.code == "US" { 1 } else { 0 };
    b_rank.cmp(&a_rank).then_with(|| b.count.cmp(&a.count))
  });

  Ok(ProxiflyPresetResponse {
    source_url,
    proxies,
    total_available,
    matched_count,
    countries,
    fetched_at_ms: now_ms(),
  })
}
