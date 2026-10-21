from pathlib import Path
import os
brief=(Path(__file__).resolve().parent/'claude-cloud-brief.md').read_text()
os.execv('/home/chenkuichen/.local/bin/claude',['claude','--model','opus','--cloud',brief])
