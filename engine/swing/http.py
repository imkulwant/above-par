"""HTTP for the nightly job: one request at a time, a pause between requests,
and one retry after a 429, a 5xx or no answer. Standard library only."""

import time
import urllib.error
import urllib.request

UA = 'Mozilla/5.0'
PAUSE = 0.5
BACKOFF = 5.0

# Replaced in tests.
sleep = time.sleep
clock = time.monotonic
_open = urllib.request.urlopen
_last: float | None = None


class SourceError(Exception):
    """A source did not give what was asked. `status` 0 means no answer."""

    def __init__(self, status: int, message: str = ''):
        super().__init__(message or f'status {status}')
        self.status = status


def _wait() -> None:
    if _last is not None:
        left = PAUSE - (clock() - _last)
        if left > 0:
            sleep(left)


def get(url: str, timeout: float = 20) -> bytes:
    """The body of `url`. Follows redirects. Raises SourceError."""
    global _last
    status = 0
    for attempt in (0, 1):
        _wait()
        request = urllib.request.Request(url, headers={'User-Agent': UA})
        try:
            with _open(request, timeout=timeout) as answer:
                return answer.read()
        except urllib.error.HTTPError as error:
            status = error.code
            error.close()
            if status != 429 and status < 500:
                raise SourceError(status) from None
        except (urllib.error.URLError, OSError):
            status = 0
        finally:
            _last = clock()
        if attempt == 0:
            sleep(BACKOFF)
    raise SourceError(status)
