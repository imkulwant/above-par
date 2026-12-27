import io
import unittest
import urllib.error
from unittest import mock

from swing import http


def _error(code):
    return urllib.error.HTTPError('https://example.com/x', code, 'error', {}, io.BytesIO(b''))


class _Answer:
    def __init__(self, body):
        self._body = body

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class GetTest(unittest.TestCase):
    def setUp(self):
        self.sleeps = []
        ticks = iter(range(0, 10_000, 100))
        patches = [
            mock.patch.object(http, 'sleep', self.sleeps.append),
            # Each reading of the clock is far later, so the pause never waits.
            mock.patch.object(http, 'clock', lambda: next(ticks)),
            mock.patch.object(http, '_last', None),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def answers(self, *results):
        calls = []

        def fake_open(request, timeout):
            calls.append(request)
            result = results[len(calls) - 1]
            if isinstance(result, Exception):
                raise result
            return _Answer(result)

        patch = mock.patch.object(http, '_open', fake_open)
        patch.start()
        self.addCleanup(patch.stop)
        return calls

    def test_retries_once_after_429_with_one_backoff(self):
        calls = self.answers(_error(429), b'ok')
        self.assertEqual(http.get('https://example.com/x'), b'ok')
        self.assertEqual(self.sleeps, [5.0])
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0].get_header('User-agent'), 'Mozilla/5.0')

    def test_two_5xx_raise_with_the_status(self):
        self.answers(_error(503), _error(503))
        with self.assertRaises(http.SourceError) as caught:
            http.get('https://example.com/x')
        self.assertEqual(caught.exception.status, 503)

    def test_a_404_is_not_tried_again(self):
        calls = self.answers(_error(404))
        with self.assertRaises(http.SourceError) as caught:
            http.get('https://example.com/x')
        self.assertEqual(caught.exception.status, 404)
        self.assertEqual(len(calls), 1)

    def test_no_answer_is_status_0_after_one_retry(self):
        calls = self.answers(urllib.error.URLError('down'), OSError('reset'))
        with self.assertRaises(http.SourceError) as caught:
            http.get('https://example.com/x')
        self.assertEqual(caught.exception.status, 0)
        self.assertEqual(len(calls), 2)

    def test_waits_between_requests(self):
        self.answers(b'a', b'b')
        with mock.patch.object(http, 'clock', lambda: 0.0):
            http.get('https://example.com/a')
            http.get('https://example.com/b')
        self.assertEqual(self.sleeps, [0.5])

    def test_thirty_requests_make_twenty_nine_pauses(self):
        self.answers(*[b'x'] * 30)
        with mock.patch.object(http, 'clock', lambda: 0.0):
            for i in range(30):
                http.get(f'https://example.com/{i}')
        self.assertEqual(self.sleeps, [0.5] * 29)
