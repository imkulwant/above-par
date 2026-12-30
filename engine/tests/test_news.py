import unittest
from datetime import datetime, timezone
from pathlib import Path

from swing.news import NEWS_LIMIT, NewsError, headlines, news_url

FIXTURES = Path(__file__).parent / 'fixtures'
NOW = datetime(2027, 1, 11, 14, 0, tzinfo=timezone.utc)


def alfa():
    return headlines((FIXTURES / 'news_alfa.xml').read_bytes(), 'ALFA', NOW)


class HeadlinesTest(unittest.TestCase):
    def test_newest_first_at_most_5_and_none_older_than_14_days(self):
        items = alfa()
        self.assertEqual(NEWS_LIMIT, 5)
        self.assertEqual(
            [item['title'] for item in items],
            [
                'Alfa Industries wins a turbine order',
                'Alfa Industries & its board to consider results on 13 January',
                'Capital goods stocks to watch this week',
                'Alfa Industries names a new chief executive',
                'Five engineering companies to watch in 2027',
            ],
        )
        self.assertEqual(items[0]['publishedAt'], '2027-01-11T06:30:00Z')
        self.assertEqual(set(items[0]), {'title', 'url', 'source', 'publishedAt'})

    def test_items_without_a_date_and_older_ones_are_left_out(self):
        # Four days later, fewer than 5 are left: 1 Jan is more than 14 days ago.
        later = datetime(2027, 1, 15, 12, 0, tzinfo=timezone.utc)
        items = headlines((FIXTURES / 'news_alfa.xml').read_bytes(), 'ALFA', later)
        self.assertEqual(
            [item['title'] for item in items],
            [
                'Alfa Industries wins a turbine order',
                'Alfa Industries & its board to consider results on 13 January',
                'Capital goods stocks to watch this week',
                'Alfa Industries names a new chief executive',
            ],
        )

    def test_the_same_title_twice_is_kept_once(self):
        items = alfa()
        board = [i for i in items if i['title'].startswith('Alfa Industries & its board')]
        self.assertEqual(len(board), 1)
        self.assertEqual(board[0]['url'], 'https://www.example.com/markets/alfa-industries-board-meeting.html')

    def test_only_https_links(self):
        # This text comes from outside.
        titles = [item['title'] for item in alfa()]
        self.assertNotIn('Alfa Industries shares rise 3%', titles)
        self.assertNotIn('A link that runs a script', titles)
        self.assertTrue(all(item['url'].startswith('https://') for item in alfa()))

    def test_the_source_is_the_host_without_www(self):
        sources = [item['source'] for item in alfa()]
        self.assertEqual(sources[:3], ['finance.yahoo.com', 'example.com', 'finance.yahoo.com'])

    def test_an_empty_feed(self):
        self.assertEqual(headlines((FIXTURES / 'news_empty.xml').read_bytes(), 'BETA', NOW), [])

    def test_answers_that_are_not_a_feed(self):
        for body in (
            b'<!DOCTYPE html><html><body>Too Many Requests</body></html>',
            b'<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa">]><rss><channel><item><title>&a;</title></item></channel></rss>',
            b'not xml at all',
        ):
            with self.assertRaises(NewsError):
                headlines(body, 'ALFA', NOW)

    def test_address(self):
        self.assertEqual(
            news_url('M&M'), 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=M%26M.NS&region=IN&lang=en-IN'
        )


if __name__ == '__main__':
    unittest.main()
