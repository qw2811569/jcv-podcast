import fcntl,termios,struct,os
fcntl.ioctl(0,termios.TIOCSWINSZ,struct.pack("HHHH",60,240,0,0))
os.execv("/home/chenkuichen/.local/bin/codex",["/home/chenkuichen/.local/bin/codex","cloud"])
