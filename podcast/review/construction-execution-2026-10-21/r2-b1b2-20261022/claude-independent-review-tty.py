from pathlib import Path
import os
brief=(Path(__file__).resolve().parent/"claude-independent-review-work-order.md").read_text()
os.execv("/home/chenkuichen/.local/bin/claude",["claude","--model","opus","--cloud",brief])
