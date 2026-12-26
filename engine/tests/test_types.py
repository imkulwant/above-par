import unittest

from swing.types import Bar, Outcome, Plan


class TypesTest(unittest.TestCase):
    def test_field_order_is_the_order_of_the_data_files(self):
        self.assertEqual(Bar._fields, ('date', 'open', 'high', 'low', 'close', 'volume'))
        self.assertEqual(Plan._fields, ('limit', 'stop', 'target', 'atr', 'hold'))
        self.assertEqual(Outcome._fields, ('status', 'fill', 'exit', 'exit_date', 'reason', 'r', 'session'))
