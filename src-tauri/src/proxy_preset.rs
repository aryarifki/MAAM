use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::net::{IpAddr, SocketAddr};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const KUNCUNG_BASE_URL: &str = "https://kuncung.pages.dev";
const DEFAULT_IP_LIST_URL: &str = "https://r2.code-hub.workers.dev/raw/pw4idqfbzfamteeh2pc";
const MAX_PROXY_ERROR_LOGS: usize = 100;
const BROWSER_USER_AGENT: &str =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyErrorLogEntry {
  pub timestamp_ms: u64,
  pub stage: String,
  pub message: String,
  pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungIpEntry {
  pub ip: String,
  pub port: String,
  pub country: String,
  pub isp: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungCountryCount {
  pub code: String,
  pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KuncungPresetData {
  pub source_url: String,
  pub ip_list_url: String,
  pub bugs: Vec<String>,
  pub workers: Vec<String>,
  pub protocols: Vec<String>,
  pub modes: Vec<String>,
  pub ip_entries: Vec<KuncungIpEntry>,
  pub countries: Vec<KuncungCountryCount>,
  pub total_ips: usize,
  pub donation_qr_url: Option<String>,
  pub fetched_at_ms: u64,
}

static PROXY_ERROR_LOGS: OnceLock<Mutex<VecDeque<ProxyErrorLogEntry>>> = OnceLock::new();

fn now_ms() -> u64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_millis() as u64)
    .unwrap_or(0)
}

fn error_log_store() -> &'static Mutex<VecDeque<ProxyErrorLogEntry>> {
  PROXY_ERROR_LOGS.get_or_init(|| Mutex::new(VecDeque::with_capacity(MAX_PROXY_ERROR_LOGS)))
}

pub fn record_proxy_error(stage: &str, message: impl Into<String>, detail: Option<String>) {
  let msg = message.into();
  eprintln!("[proxy-error][{stage}] {msg}");
  if let Ok(mut guard) = error_log_store().lock() {
    if guard.len() >= MAX_PROXY_ERROR_LOGS {
      guard.pop_back();
    }
    guard.push_front(ProxyErrorLogEntry {
      timestamp_ms: now_ms(),
      stage: stage.to_string(),
      message: msg,
      detail,
    });
  }
}

pub fn get_proxy_error_logs() -> Vec<ProxyErrorLogEntry> {
  error_log_store()
    .lock()
    .map(|g| g.iter().cloned().collect())
    .unwrap_or_default()
}

pub fn clear_proxy_error_logs() {
  if let Ok(mut guard) = error_log_store().lock() {
    guard.clear();
  }
}

fn build_http_client(resolve_override: Option<(&str, IpAddr, u16)>) -> Result<reqwest::Client, String> {
  let mut builder = reqwest::Client::builder()
    .connect_timeout(Duration::from_secs(8))
    .read_timeout(Duration::from_secs(12))
    .timeout(Duration::from_secs(18))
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
      client.get(&doh_url).header("Accept", "application/dns-json").send(),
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
  let send_fut = client.get(url).send();
  let resp = tokio::time::timeout(Duration::from_secs(18), send_fut)
    .await
    .map_err(|_| format!("Timeout menghubungi {url}"))?
    .map_err(|e| format!("Gagal terhubung ke {url}: {e}"))?;
  let status = resp.status();
  if !status.is_success() {
    return Err(format!("Server {url} mengembalikan HTTP {status}"));
  }
  tokio::time::timeout(Duration::from_secs(15), resp.text())
    .await
    .map_err(|_| format!("Timeout membaca respons {url}"))?
    .map_err(|e| format!("Gagal membaca respons {url}: {e}"))
}

async fn http_get_text(url: &str, stage: &str) -> Result<String, String> {
  let client = match build_http_client(None) {
    Ok(c) => c,
    Err(e) => {
      record_proxy_error(stage, &e, None);
      return Err(e);
    }
  };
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
      record_proxy_error(stage, &first_err, Some(url.to_string()));
      Err(first_err)
    }
  }
}

fn extract_select_block<'a>(html: &'a str, select_id: &str) -> Option<&'a str> {
  let needle_dq = format!("id=\"{select_id}\"");
  let needle_sq = format!("id='{select_id}'");
  let start = html.find(&needle_dq).or_else(|| html.find(&needle_sq))?;
  let after = &html[start..];
  let end = after.find("</select>")?;
  Some(&after[..end])
}

fn extract_select_option_values(html: &str, select_id: &str) -> Vec<String> {
  let Some(block) = extract_select_block(html, select_id) else {
    return Vec::new();
  };
  let mut values = Vec::new();
  let mut rest = block;
  while let Some(pos) = rest.find("<option") {
    rest = &rest[pos + 7..];
    let Some(tag_end) = rest.find('>') else {
      break;
    };
    let attrs = &rest[..tag_end];
    rest = &rest[tag_end + 1..];
    let val = extract_attr_value(attrs, "value");
    if let Some(v) = val {
      let trimmed = v.trim();
      if !trimmed.is_empty() && trimmed != "custom" && !values.iter().any(|x| x == trimmed) {
        values.push(trimmed.to_string());
      }
    }
  }
  values
}

fn extract_attr_value(attrs: &str, attr_name: &str) -> Option<String> {
  let dq = format!("{attr_name}=\"");
  if let Some(i) = attrs.find(&dq) {
    let after = &attrs[i + dq.len()..];
    if let Some(end) = after.find('"') {
      return Some(after[..end].to_string());
    }
  }
  let sq = format!("{attr_name}='");
  if let Some(i) = attrs.find(&sq) {
    let after = &attrs[i + sq.len()..];
    if let Some(end) = after.find('\'') {
      return Some(after[..end].to_string());
    }
  }
  None
}

fn extract_ip_list_url(html: &str) -> String {
  if let Some(fn_pos) = html.find("ambilIPPort") {
    let slice = &html[fn_pos..html.len().min(fn_pos + 800)];
    if let Some(fetch_pos) = slice.find("fetch(") {
      let after = &slice[fetch_pos + 6..];
      let quote = after.chars().find(|c| *c == '\'' || *c == '"');
      if let Some(q) = quote {
        if let Some(q_start) = after.find(q) {
          let rest = &after[q_start + 1..];
          if let Some(q_end) = rest.find(q) {
            let candidate = rest[..q_end].trim();
            if candidate.starts_with("https://") || candidate.starts_with("http://") {
              return candidate.to_string();
            }
          }
        }
      }
    }
  }
  DEFAULT_IP_LIST_URL.to_string()
}

fn extract_donation_qr_url(html: &str) -> Option<String> {
  let block_pos = html
    .find("class=\"qr-donation\"")
    .or_else(|| html.find("class='qr-donation'"))
    .or_else(|| html.find("alt=\"QRIS Donasi\""))?;
  let window_start = block_pos.saturating_sub(120);
  let window_end = (block_pos + 500).min(html.len());
  let slice = &html[window_start..window_end];
  let img_pos = slice.find("<img")?;
  let img_slice = &slice[img_pos..];
  let img_end = img_slice.find('>')?;
  let src = extract_attr_value(&img_slice[..img_end], "src")?;
  let trimmed = src.trim();
  if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
    Some(trimmed.to_string())
  } else {
    None
  }
}

fn extract_output_div(html: &str) -> Option<String> {
  let marker_dq = "class=\"output\"";
  let marker_sq = "class='output'";
  let pos = html.find(marker_dq).or_else(|| html.find(marker_sq))?;
  let after = &html[pos..];
  let gt = after.find('>')?;
  let content = &after[gt + 1..];
  let close = content.find("</div>")?;
  let text = content[..close].trim();
  if text.is_empty() {
    None
  } else {
    Some(text.to_string())
  }
}

pub async fn fetch_kuncung_preset() -> Result<KuncungPresetData, String> {
  match tokio::time::timeout(Duration::from_secs(30), fetch_kuncung_preset_inner()).await {
    Ok(res) => res,
    Err(_) => {
      let msg = "Sinkronisasi preset kuncung.pages.dev timeout (>30 detik)".to_string();
      record_proxy_error("kuncung_timeout", &msg, None);
      Err(msg)
    }
  }
}

async fn fetch_kuncung_preset_inner() -> Result<KuncungPresetData, String> {
  let html = http_get_text(KUNCUNG_BASE_URL, "kuncung_fetch_html").await?;

  let bugs = extract_select_option_values(&html, "bugList");
  let workers = extract_select_option_values(&html, "hostSNIList");
  let mut protocols = extract_select_option_values(&html, "jenis");
  if protocols.is_empty() {
    protocols = vec!["vless".to_string(), "trojan".to_string()];
  }
  let modes = vec![
    "normal".to_string(),
    "onering".to_string(),
    "wildcard".to_string(),
    "sni".to_string(),
  ];

  if bugs.is_empty() || workers.is_empty() {
    let msg = "Struktur HTML kuncung.pages.dev tidak berisi daftar bug/worker yang diharapkan".to_string();
    record_proxy_error(
      "kuncung_parse_html",
      &msg,
      Some(format!("bugs={}, workers={}", bugs.len(), workers.len())),
    );
    return Err(msg);
  }

  let ip_list_url = extract_ip_list_url(&html);
  let donation_qr_url = extract_donation_qr_url(&html);
  let mut ip_entries = Vec::new();
  let mut country_counts: HashMap<String, usize> = HashMap::new();
  let mut sampled_counts: HashMap<String, usize> = HashMap::new();
  let mut total_ips = 0usize;

  match http_get_text(&ip_list_url, "kuncung_fetch_ips").await {
    Ok(csv) => {
      for line in csv.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
          continue;
        }
        let parts: Vec<&str> = trimmed.split(',').collect();
        if parts.len() >= 2 {
          total_ips += 1;
          let cc = parts
            .get(2)
            .map(|s| s.trim().to_ascii_uppercase())
            .unwrap_or_default();
          if !cc.is_empty() {
            *country_counts.entry(cc.clone()).or_insert(0) += 1;
          }
          let cap = match cc.as_str() {
            "SG" | "US" => 100,
            _ => 35,
          };
          let cur_sampled = sampled_counts.get(&cc).copied().unwrap_or(0);
          if cur_sampled < cap && ip_entries.len() < 1500 {
            sampled_counts.insert(cc.clone(), cur_sampled + 1);
            ip_entries.push(KuncungIpEntry {
              ip: parts[0].trim().to_string(),
              port: parts[1].trim().to_string(),
              country: cc,
              isp: parts.get(3).map(|s| s.trim()).unwrap_or("").to_string(),
            });
          }
        }
      }
    }
    Err(_) => {}
  }

  let mut countries: Vec<KuncungCountryCount> = country_counts
    .into_iter()
    .map(|(code, count)| KuncungCountryCount { code, count })
    .collect();
  countries.sort_by(|a, b| {
    let a_rank = if a.code == "SG" { 2 } else if a.code == "US" { 1 } else { 0 };
    let b_rank = if b.code == "SG" { 2 } else if b.code == "US" { 1 } else { 0 };
    b_rank.cmp(&a_rank).then_with(|| b.count.cmp(&a.count))
  });

  Ok(KuncungPresetData {
    source_url: KUNCUNG_BASE_URL.to_string(),
    ip_list_url,
    bugs,
    workers,
    protocols,
    modes,
    ip_entries,
    countries,
    total_ips,
    donation_qr_url,
    fetched_at_ms: now_ms(),
  })
}

pub async fn generate_kuncung_proxy(
  domain: &str,
  host: &str,
  path: &str,
  protocol: &str,
  mode: &str,
) -> Result<String, String> {
  let clean_domain = domain.trim();
  let clean_host = host.trim();
  let raw_path = path.trim();
  if clean_domain.is_empty() || clean_host.is_empty() || raw_path.is_empty() {
    let msg = "Domain bug, worker, dan path IP:PORT wajib diisi".to_string();
    record_proxy_error("kuncung_generate_validate", &msg, None);
    return Err(msg);
  }
  let normalized_path = if raw_path.starts_with('/') {
    raw_path.to_string()
  } else {
    format!("/{raw_path}")
  };

  let endpoint = format!("{KUNCUNG_BASE_URL}/api{normalized_path}");
  let full_url = url::Url::parse_with_params(
    &endpoint,
    &[
      ("domain", clean_domain),
      ("host", clean_host),
      ("type", protocol.trim()),
      ("mode", mode.trim()),
    ],
  )
  .map(|u| u.to_string())
  .map_err(|e| {
    let msg = format!("URL generator tidak valid: {e}");
    record_proxy_error("kuncung_generate_url", &msg, Some(endpoint.clone()));
    msg
  })?;

  let html = http_get_text(&full_url, "kuncung_generate_http").await?;

  match extract_output_div(&html) {
    Some(uri) => Ok(uri),
    None => {
      let msg = "Respons generator kuncung.pages.dev tidak berisi URI konfigurasi".to_string();
      record_proxy_error(
        "kuncung_generate_parse",
        &msg,
        Some(html.chars().take(240).collect()),
      );
      Err(msg)
    }
  }
}
