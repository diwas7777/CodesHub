# For education and authorised testing only; only run against systems you
# own or have written permission to test.
#just a basic port scanner
# Requires the python-nmap package (pip install python-nmap) and the nmap binary.
# Named nmap_scanner.py (not nmap.py) so that `import nmap` loads python-nmap, not this file.
import nmap
import sys

target = str(sys.argv[1])
ports = [21,22,80,443,8080]

scan_v = nmap.PortScanner()

print("\nScanning",target,"for ports  21,22,80,443,8080.....\n")

for port in ports:
    portscan = scan_v.scan(target,str(port))
    print("Port",port,"is",portscan['scan'][target]['tcp'][port]['state'])

print("\nHost",target,"is",portscan['scan'][target]['status']['state'])
