"""Verify actual systemd calendar expressions; no units are installed."""
import os
from pathlib import Path
import subprocess
import unittest
from datetime import datetime

REPO = Path(__file__).resolve().parents[2]

class DeploymentTest(unittest.TestCase):
    def test_calendar_never_starts_in_wednesday_friday_recording_window(self):
        timer = (REPO / 'deploy/systemd-user-formal/jcv-podcast-postrecord.timer').read_text()
        expressions = [line.split('=',1)[1] for line in timer.splitlines() if line.startswith('OnCalendar=')]
        self.assertEqual(len(expressions),3)
        self.assertIn('Persistent=false',timer)
        for day in ('2026-11-04','2026-11-06'):
            for expression in expressions:
                reply = subprocess.run(['systemd-analyze','calendar','--iterations=1','--base-time='+day+' 12:59:59',expression],
                    env={**os.environ,'TZ':'Asia/Taipei'},capture_output=True,text=True,check=True)
                next_line = next(line.split('Next elapse:',1)[1].strip() for line in reply.stdout.splitlines() if 'Next elapse:' in line)
                next_at = datetime.strptime(next_line,'%a %Y-%m-%d %H:%M:%S %Z') if next_line.endswith('UTC') else datetime.strptime(next_line.rsplit(' ',1)[0],'%a %Y-%m-%d %H:%M:%S')
                self.assertFalse(next_at.strftime('%Y-%m-%d')==day and (13,0)<=(next_at.hour,next_at.minute)<(22,0),reply.stdout)
        # Exactly ten minutes across ordinary daytime; 12:50 is the final pre-window tick.
        for expression,base,expected in [(expressions[0],'2026-11-05 12:00:01','2026-11-05 12:10:00'),
            (expressions[1],'2026-11-06 12:40:01','2026-11-06 12:50:00'),
            (expressions[2],'2026-11-06 21:59:59','2026-11-06 22:00:00')]:
            reply=subprocess.run(['systemd-analyze','calendar','--base-time='+base,expression],env={**os.environ,'TZ':'Asia/Taipei'},capture_output=True,text=True,check=True)
            self.assertIn(expected,reply.stdout)

    def test_service_bounds_and_existing_pin_consumer(self):
        service=(REPO/'deploy/systemd-user-formal/jcv-podcast-postrecord.service').read_text()
        for directive in ('Type=oneshot','TimeoutStartSec=7500','KillMode=control-group','Nice=10','CPUQuota=400%','MemoryMax=8G',
            'EnvironmentFile=/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env'):
            self.assertIn(directive,service)
        self.assertNotIn('OnActiveSec=',(REPO/'deploy/systemd-user-formal/jcv-podcast-postrecord.timer').read_text())

class StageWindowTest(unittest.TestCase):
    def test_stage_upper_bound_must_fit_before_1300(self):
        import importlib.util
        spec=importlib.util.spec_from_file_location('postrecord_window',REPO/'podcast/tools/run-postrecord-transcript.py')
        worker=importlib.util.module_from_spec(spec);spec.loader.exec_module(worker)
        for day in ('2026-11-04','2026-11-06'):
            for clock,seconds,fits in [('12:50:00',7200,False),('12:50:00',600,True),('12:59:59',2,False),
                    ('13:00:00',1,False),('21:59:59',1,False),('22:00:00',7200,True),('10:59:59',7200,True)]:
                with self.subTest(day=day,clock=clock,seconds=seconds):
                    self.assertEqual(worker.stage_fits(seconds,datetime.fromisoformat(day+'T'+clock+'+08:00')),fits)

class RelayDeploymentTest(unittest.TestCase):
    def test_relay_calendar_matches_postrecord_windows_and_ten_minute_spacing(self):
        timer=(REPO/'deploy/systemd-user/jcv-podcast-correction-relay.timer').read_text()
        expressions=[line.split('=',1)[1] for line in timer.splitlines() if line.startswith('OnCalendar=')]
        self.assertEqual(len(expressions),2)
        for base,expected in [('2026-11-04 17:59:59','2026-11-04 18:00:00'),
                ('2026-11-04 18:00:01','2026-11-04 18:10:00'),
                ('2026-11-04 23:50:01','2026-11-05 00:00:00'),
                ('2026-11-05 11:50:01','2026-11-06 18:00:00'),
                ('2026-11-06 17:59:59','2026-11-06 18:00:00'),
                ('2026-11-07 11:50:01','2026-11-11 18:00:00')]:
            dates=[]
            for expression in expressions:
                reply=subprocess.run(['systemd-analyze','calendar','--base-time='+base,expression],
                    env={**os.environ,'TZ':'Asia/Taipei'},capture_output=True,text=True,check=True)
                next_line=next(line.split('Next elapse:',1)[1].strip() for line in reply.stdout.splitlines() if 'Next elapse:' in line)
                dates.append(' '.join(next_line.split()[1:3]))
            self.assertEqual(min(dates),expected)

    def test_all_defaults_off_and_development_timer_is_uninstalled_candidate(self):
        import json
        settings=json.loads((REPO/'deploy/podcast-local.production.example.json').read_bytes())['postrecord']
        self.assertIs(settings['enabled'],False)
        self.assertIs(settings['correction']['enabled'],False)
        self.assertIs(settings['notion_append_enabled'],False)
        self.assertEqual(settings['correction']['route'],'app')
        self.assertIs(json.loads((REPO/'deploy/postrecord-correction-relay.example.json').read_bytes())['enabled'],False)
        timer=(REPO/'deploy/systemd-user/jcv-podcast-correction-relay.timer').read_text()
        self.assertNotIn('WantedBy=',timer)
        self.assertIn('Persistent=false',timer)
        service=(REPO/'deploy/systemd-user/jcv-podcast-correction-relay.service').read_text()
        self.assertIn('ConditionHost=jcv-code-dev*',service)
        self.assertIn('KillMode=control-group',service)
        self.assertNotIn('sync-transcript-to-notion',service)
