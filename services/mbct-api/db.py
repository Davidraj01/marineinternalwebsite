"""Thread-safe PostgreSQL connection pool and health check utilities."""

from collections.abc import Iterator
from contextlib import contextmanager
import threading
from typing import Any

from psycopg2.pool import ThreadedConnectionPool

_POOL_LOCK = threading.Lock()
_POOLS: dict[str, ThreadedConnectionPool] = {}

DEFAULT_MIN_CONN = 1
DEFAULT_MAX_CONN = 10
DEFAULT_CONNECT_TIMEOUT_SECONDS = 10
DEFAULT_STATEMENT_TIMEOUT_MS = 15000


def _get_or_create_pool(database_url: str) -> ThreadedConnectionPool:
    with _POOL_LOCK:
        pool = _POOLS.get(database_url)
        if pool is None or pool.closed:
            pool = ThreadedConnectionPool(
                minconn=DEFAULT_MIN_CONN,
                maxconn=DEFAULT_MAX_CONN,
                dsn=database_url,
                connect_timeout=DEFAULT_CONNECT_TIMEOUT_SECONDS,
                options=f"-c statement_timeout={DEFAULT_STATEMENT_TIMEOUT_MS}",
            )
            _POOLS[database_url] = pool
        return pool


@contextmanager
def get_connection(database_url: str) -> Iterator[Any]:
    """Borrow a pooled PostgreSQL connection and return it safely on exit."""
    pool = _get_or_create_pool(database_url)
    connection = pool.getconn()
    try:
        yield connection
    finally:
        is_closed = bool(getattr(connection, "closed", 0))
        pool.putconn(connection, close=is_closed)


def close_all_pools() -> None:
    """Close all cached connection pools (used on shutdown or test cleanup)."""
    with _POOL_LOCK:
        for pool in _POOLS.values():
            if not pool.closed:
                pool.closeall()
        _POOLS.clear()
