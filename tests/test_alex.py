"""Check role settings and request packaging with an isolated fake provider."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import alex
import engine


def turn(text='Actually, make it a large.', **extra):
    data = dict(persona=4, scene=0, mode=0, level=2, round=1, spice=3, tasks=['Order coffee'], title='Cafe', npc='barista', me='customer', history=[{'role': 'me', 'text': text}])
    return {**data, **extra}


class Alex(unittest.TestCase):

    def test_all_strengths_and_levels(self):
        for s in range(5):
            for level, limit in enumerate([1, 2, 4, 4]):
                self.assertEqual(alex.tone(turn(spice=s, level=level))[0], min(limit, s))

    def test_polite(self):
        for t in ('I feel nervous', '我的英语很差', 'please speak slower', 'I want two coffee.', '再见', 'Stop joking.', 'No more sarcasm please.', "I don't understand."):
            self.assertEqual(alex.tone(turn(t, spice=4))[0], 0, t)
        self.assertEqual(alex.tone(turn(quiet=True))[0], 0)
        self.assertEqual(alex.tone(turn(supported=True))[0], 0)

    def test_pivot(self):
        self.assertEqual(alex.tone(turn(history=[dict(role='me', text='I am anxious.'), dict(role='npc', text='Okay.'), dict(role='me', text='A coffee.')])), (0, 'ease'))
        self.assertEqual(alex.tone(turn(round=2)), (0, 'pause'))

    def test_scene_and_isolation(self):
        for scene in range(8):
            samples = ['large', 'quiet', 'jacket', 'station', 'reception', 'flight logs', 'walk', 'eight']
            msg = engine.messages(turn(samples[scene], scene=scene))[0]['content']
            self.assertNotIn('Style reference only', str(engine.messages(turn('Thank you', scene=scene))))
            self.assertIn(alex.CARD['scenes'][scene][2], msg)
            self.assertEqual(msg.count('Style reference only'), 1)
            self.assertIn('Return only JSON', msg)
        for data in [turn(mode=3), turn(swapped=True), turn(quiet=True), turn(spice=0)]:
            self.assertNotIn('Style reference only', engine.messages(data)[0]['content'])
        for persona in (0, 1, 2, 3, 5, 6):
            p = engine.messages(turn(persona=persona))
            self.assertEqual(p, engine.messages(turn(persona=persona, spice=0)))
            self.assertNotIn('Alex', p[0]['content'])

    def test_help_and_test_never_add_role(self):
        for x in (dict(test=True), dict(help='to go')):
            self.assertNotIn('Alex', str(engine.messages(x)))

    def test_call_count_and_format(self):
        m = engine.Model()
        with patch.object(engine, 'transport', return_value=('OK', 1)) as send:
            m.ask(dict(test=True, kind='deepseek', key='DEMO_PLACEHOLDER', url=engine.PRESETS['deepseek'][0], model='deepseek-flash'))
            send.reset_mock()
            send.return_value = ('{"reply":"Large it is.","done":[0],"facts":"large","end":false}', 19)
            reply = m.ask(turn())
            send.assert_called_once()
            self.assertEqual(reply['facts'], 'large')
            self.assertEqual(reply['done'], [0])
            prompt = str(send.call_args.args[2])
            self.assertIn('Alex', prompt)
            self.assertNotIn('DEMO_PLACEHOLDER', prompt)
            self.assertNotIn('employment back', prompt)
if __name__ == '__main__':
    unittest.main(verbosity=2)
