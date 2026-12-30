#!/usr/bin/env python3
"""Detect whether a WEBZONEBW PC Cleaner agent is answering on 127.0.0.1:PORT.

Exit 0 = a PC Cleaner agent (401 unauthenticated or 200) answered.
Exit 1 = nothing / connection refused / some non-HTTP listener.

Pure stdlib. Used by START-PC-CLEANER.bat because a .bat cannot make
HTTP calls natively and PowerShell must not be relied on.
"""

import sys
import urllib.error
import urllib.request

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
URL = "http://127.0.0.1:%d/api/pc-cleaner/status" % PORT

try:
    req = urllib.request.Request(URL)
    with urllib.request.urlopen(req, timeout=2) as r:
        sys.exit(0 if r.status == 200 else 1)
except urllib.error.HTTPError as e:
    sys.exit(0 if e.code == 401 else 1)
except Exception:
    sys.exit(1)
