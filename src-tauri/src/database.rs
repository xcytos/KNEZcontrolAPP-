use std::path::PathBuf;
use sqlx::postgres::PgPool;
use rusqlite::{Connection, Result as SqliteResult};

// PostgreSQL Configuration
#[derive(Debug, Clone)]
pub struct PostgresConfig {
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    pub password: String,
}

/// Percent-encode a string for safe use inside a URL's userinfo section.
/// Credentials like "TAQWIN!@#777" contain '@'/'#' which otherwise break
/// URL parsing (sea-orm panic: "Fail to parse database URL: EmptyHost").
pub fn encode_url_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

impl PostgresConfig {
    pub fn connection_string(&self) -> String {
        format!(
            "postgresql://{}:{}@{}:{}/{}?sslmode=require",
            encode_url_component(&self.user),
            encode_url_component(&self.password),
            self.host,
            self.port,
            self.database
        )
    }
}

// SQLite Operations (for Data Explorer generic functions)
pub fn connect_sqlite(db_path: PathBuf) -> SqliteResult<Connection> {
    Connection::open(db_path)
}

// PostgreSQL Operations
pub async fn connect_postgres(config: PostgresConfig) -> Result<PgPool, sqlx::Error> {
    use sqlx::postgres::PgPoolOptions;
    use std::time::Duration;
    
    let pool = PgPoolOptions::new()
        .max_connections(20)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(300))
        .max_lifetime(Duration::from_secs(1800))
        .connect(&config.connection_string())
        .await?;
    
    Ok(pool)
}
