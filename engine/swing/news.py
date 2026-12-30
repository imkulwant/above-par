"""Recent headlines for a stock from Yahoo's RSS feed. Shown on the News tab,
and never used for a chance, a rank or a plan.

parse_time and parse_rss are copied from day-trader-skill,
trader-news/news.py, commit 3d0f4ef, MIT. See engine/THIRD_PARTY.md. The only
changes: NewsError is defined here, and a feed with a DTD is refused before
parsing, because this text comes from outside."""

import datetime as _dt
import email.utils
import re
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

NEWS_URL = 'https://feeds.finance.yahoo.com/rss/2.0/headline?s={}&region=IN&lang=en-IN'
NEWS_LIMIT = 5
NEWS_DAYS = 14
TEXT_LIMIT = 500  # the contract's longest text


class NewsError(Exception):
    pass


def news_url(symbol: str) -> str:
    return NEWS_URL.format(urllib.parse.quote(f'{symbol}.NS', safe=''))


# ---------------------------------------------------------------- from day-trader-skill, unchanged

def _local(tag):
    return tag.rsplit("}", 1)[-1]


def _text(el, name):
    for c in el.iter():
        if _local(c.tag) == name:
            return (c.text or "").strip()
    return ""


def parse_time(value):
    """RFC 822 (RSS) or ISO 8601 (Atom) -> aware UTC datetime, or None."""
    value = (value or "").strip()
    if not value:
        return None
    try:
        d = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        d = None
    if d is None:
        try:
            d = _dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=_dt.timezone.utc)
    return d.astimezone(_dt.timezone.utc)


def parse_rss(data, ticker):
    """Yahoo headline RSS -> items."""
    try:
        root = ET.fromstring(data)
    except ET.ParseError as exc:
        raise NewsError("RSS for %s is not valid XML: %s" % (ticker, exc))
    out = []
    for it in root.iter("item"):
        title = _text(it, "title")
        link = _text(it, "link")
        guid = _text(it, "guid") or link
        out.append({"id": "rss:" + guid, "source": "Yahoo Finance", "kind": "headline",
                    "ticker": ticker, "title": title, "summary": _text(it, "description"),
                    "link": link, "time": parse_time(_text(it, "pubDate"))})
    return out


# ---------------------------------------------------------------- Above Par

def _source(url: str) -> str | None:
    """The host of an https link without www., or None for any other link."""
    try:
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return None
    host = (parts.hostname or '').lower()
    if parts.scheme != 'https' or not host or any(c.isspace() for c in url):
        return None
    return host.removeprefix('www.')


def headlines(data: bytes, symbol: str, now: datetime) -> list[dict]:
    """At most 5 headlines of the last 14 days, newest first, each title once.
    Items without a date or an https link are left out."""
    # A feed has no use for a DTD, and entities from one could be expanded.
    if b'<!DOCTYPE' in data[:4096].upper() or b'<!ENTITY' in data.upper():
        raise NewsError('the answer is not a feed')
    oldest = now - timedelta(days=NEWS_DAYS)
    found = []
    for item in parse_rss(data, symbol):
        title = re.sub(r'\s+', ' ', item['title']).strip()[:TEXT_LIMIT]
        source = _source(item['link'])
        when = item['time']
        if not title or source is None or when is None or when < oldest or when > now + timedelta(days=1):
            continue
        found.append((when, title, item['link'], source))
    found.sort(key=lambda f: f[0], reverse=True)
    seen, result = set(), []
    for when, title, url, source in found:
        if title.casefold() in seen:
            continue
        seen.add(title.casefold())
        result.append({
            'title': title,
            'url': url,
            'source': source[:TEXT_LIMIT],
            'publishedAt': when.strftime('%Y-%m-%dT%H:%M:%SZ'),
        })
        if len(result) == NEWS_LIMIT:
            break
    return result
