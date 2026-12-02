//! Bearer token and loopback-only access for the MCP gateway.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

/// Reject non-loopback peers (403).
pub fn assert_loopback(peer: SocketAddr) -> Result<(), AuthError> {
    if is_loopback(peer.ip()) {
        Ok(())
    } else {
        Err(AuthError::ForbiddenRemote)
    }
}

pub fn is_loopback(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4 == Ipv4Addr::LOCALHOST,
        IpAddr::V6(v6) => v6 == Ipv6Addr::LOCALHOST,
    }
}

/// Validate `Authorization: Bearer <token>`.
pub fn validate_bearer(header: Option<&str>, expected: &str) -> Result<(), AuthError> {
    let Some(raw) = header else {
        return Err(AuthError::Unauthorized);
    };
    let token = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))
        .ok_or(AuthError::Unauthorized)?;
    if token.trim() == expected {
        Ok(())
    } else {
        Err(AuthError::Unauthorized)
    }
}

/// Loopback-local policy: missing Authorization is OK; if present it must match.
pub fn validate_bearer_optional(header: Option<&str>, expected: &str) -> Result<(), AuthError> {
    if header.is_none() {
        return Ok(());
    }
    validate_bearer(header, expected)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AuthError {
    Unauthorized,
    ForbiddenRemote,
    ForbiddenOrigin,
}

impl AuthError {
    pub fn status_code(&self) -> u16 {
        match self {
            AuthError::Unauthorized => 401,
            AuthError::ForbiddenRemote | AuthError::ForbiddenOrigin => 403,
        }
    }

    pub fn code_str(&self) -> &'static str {
        match self {
            AuthError::Unauthorized => "unauthorized",
            AuthError::ForbiddenRemote => "forbidden_remote",
            AuthError::ForbiddenOrigin => "forbidden_origin",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_v4_ok() {
        let peer = SocketAddr::from(([127, 0, 0, 1], 8080));
        assert!(assert_loopback(peer).is_ok());
    }

    #[test]
    fn non_loopback_rejected() {
        let peer = SocketAddr::from(([192, 168, 1, 1], 8080));
        assert_eq!(
            assert_loopback(peer).unwrap_err(),
            AuthError::ForbiddenRemote
        );
    }

    #[test]
    fn bearer_valid() {
        assert!(validate_bearer(Some("Bearer abc123"), "abc123").is_ok());
        assert!(validate_bearer(Some("bearer abc123"), "abc123").is_ok());
    }

    #[test]
    fn bearer_missing_or_wrong() {
        assert_eq!(
            validate_bearer(None, "x").unwrap_err(),
            AuthError::Unauthorized
        );
        assert_eq!(
            validate_bearer(Some("Basic x"), "x").unwrap_err(),
            AuthError::Unauthorized
        );
        assert_eq!(
            validate_bearer(Some("Bearer wrong"), "right").unwrap_err(),
            AuthError::Unauthorized
        );
    }

    #[test]
    fn bearer_optional_allows_missing() {
        assert!(validate_bearer_optional(None, "x").is_ok());
        assert!(validate_bearer_optional(Some("Bearer x"), "x").is_ok());
        assert_eq!(
            validate_bearer_optional(Some("Bearer wrong"), "x").unwrap_err(),
            AuthError::Unauthorized
        );
    }
}