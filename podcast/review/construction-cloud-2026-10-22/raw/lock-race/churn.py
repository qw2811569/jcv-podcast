import fcntl, os, sys, tempfile, time
d=tempfile.mkdtemp(prefix='churn-'); fds=[]
for i in range(60):
    fd=os.open(os.path.join(d,str(i)),os.O_CREAT|os.O_RDWR); fcntl.flock(fd,fcntl.LOCK_EX); fds.append(fd)
end=time.time()+float(sys.argv[1])
while time.time()<end:
    for fd in fds[:20]:
        fcntl.flock(fd,fcntl.LOCK_UN); fcntl.flock(fd,fcntl.LOCK_EX)
