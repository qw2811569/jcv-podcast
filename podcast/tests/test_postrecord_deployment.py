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
        self.assertEqual(len(expressions),4)
        self.assertIn('Persistent=false',timer)
        for day in ('2026-11-04','2026-11-06'):
            for expression in expressions:
                reply = subprocess.run(['systemd-analyze','calendar','--iterations=1','--base-time='+day+' 15:29:59',expression],
                    env={**os.environ,'TZ':'Asia/Taipei'},capture_output=True,text=True,check=True)
                next_line = next(line.split('Next elapse:',1)[1].strip() for line in reply.stdout.splitlines() if 'Next elapse:' in line)
                next_at = datetime.strptime(next_line,'%a %Y-%m-%d %H:%M:%S %Z') if next_line.endswith('UTC') else datetime.strptime(next_line.rsplit(' ',1)[0],'%a %Y-%m-%d %H:%M:%S')
                self.assertFalse(next_at.strftime('%Y-%m-%d')==day and (15,30)<=(next_at.hour,next_at.minute)<(22,0),reply.stdout)
        # Exactly ten minutes across ordinary daytime; 15:20 is the final pre-window tick.
        for expression,base,expected in [(expressions[0],'2026-11-05 12:00:01','2026-11-05 12:10:00'),
            (expressions[2],'2026-11-06 15:10:01','2026-11-06 15:20:00'),
            (expressions[3],'2026-11-06 21:59:59','2026-11-06 22:00:00')]:
            reply=subprocess.run(['systemd-analyze','calendar','--base-time='+base,expression],env={**os.environ,'TZ':'Asia/Taipei'},capture_output=True,text=True,check=True)
            self.assertIn(expected,reply.stdout)

    def test_service_bounds_and_existing_pin_consumer(self):
        service=(REPO/'deploy/systemd-user-formal/jcv-podcast-postrecord.service').read_text()
        for directive in ('Type=oneshot','TimeoutStartSec=7500','KillMode=control-group','Nice=10','CPUQuota=400%','MemoryMax=8G',
            'EnvironmentFile=/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env'):
            self.assertIn(directive,service)
        self.assertNotIn('OnActiveSec=',(REPO/'deploy/systemd-user-formal/jcv-podcast-postrecord.timer').read_text())
