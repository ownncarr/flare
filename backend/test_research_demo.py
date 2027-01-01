import unittest
from research_demo import ResearchDemo


class ResearchDemoTests(unittest.TestCase):
    def setUp(self):
        self.demo = ResearchDemo()
        self.scores = {e: dict(auc=0.8, accuracy=0.75, sensitivity=0.7, specificity=1.0) for e in ('global', 'pune', 'mumbai', 'delhi', 'chennai')}

    def unlock(self):
        for phase in ('baseline', 'trained'):
            self.demo.record(phase, self.scores)

    def test_requires_both_measured_stages(self):
        with self.assertRaises(ValueError):
            self.demo.start('paper.pdf')
        self.demo.record('trained', self.scores)
        self.assertFalse(self.demo.snapshot()['unlocked'])

    def test_manual_test_preserves_measured_scores_and_does_not_compound(self):
        self.unlock()
        self.demo.start('paper.pdf')
        with self.assertRaises(ValueError):
            self.demo.start_test()
        self.demo.run(delay=0)
        self.assertEqual(self.demo.snapshot()['phase'], 'ready')
        self.assertIsNone(self.demo.snapshot()['result'])
        self.demo.start_test()
        self.assertIsNone(self.demo.snapshot()['result'])
        with self.assertRaises(ValueError):
            self.demo.start_test()
        result = self.demo.run_test(delay=0)['result']
        self.assertEqual(self.demo.snapshot()['test_completed'], 30)
        self.assertIsNotNone(self.demo.snapshot()['test_finished_at'])
        self.assertEqual({e['who'] for e in self.demo.snapshot()['events']}, {'research', *self.scores})
        self.assertTrue(result['simulated'])
        self.assertEqual(result['trained'], self.scores)
        self.assertAlmostEqual(result['research']['global']['auc'], 0.84)
        self.assertEqual(result['research']['global']['specificity'], 1.0)
        self.demo.start_test()
        self.assertEqual(self.demo.run_test(delay=0)['result'], result)
        result['trained']['global']['auc'] = 0
        self.assertEqual(self.demo.evaluations['trained'], self.scores)

    def test_reset_and_retraining_invalidate_research(self):
        self.unlock()
        self.demo.start('paper.pdf')
        self.demo.run(delay=0)
        self.demo.start_test()
        self.demo.run_test(delay=0)
        self.demo.reset(keep_baseline=True)
        self.assertFalse(self.demo.snapshot()['unlocked'])
        self.assertEqual(self.demo.evaluations, {'baseline': self.scores})
        self.assertIsNone(self.demo.snapshot()['result'])
        self.demo.reset()
        self.assertEqual(self.demo.evaluations, {})


if __name__ == '__main__':
    unittest.main()
