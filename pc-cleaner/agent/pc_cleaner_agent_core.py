#!/usr/bin/env python3
"""
WEBZONEBW PC Cleaner — Agent Core Wrapper
=======================================================================
Re-exports the proven, working functions from the main polling agent
(`pc-cleaner-agent.py`). Because that filename contains hyphens it is
not a valid Python module name, so this wrapper loads it by path and
re-exports only what local_server.py needs.

This wrapper does NOT start the polling loop, does NOT contact the
WEBZONEBW server, and stores no identity/token. It exposes only
read-only diagnostics + the safe, confirm-gated cleanup path.

Requires: Python 3.8+. No third-party dependencies.
"""

import importlib.util
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

_AGENT_PATH = os.path.join(_HERE, "pc-cleaner-agent.py")


def _load_agent_module():
    if not os.path.isfile(_AGENT_PATH):
        raise ImportError(
            "Agent file not found: %s -- local mode cannot start." % _AGENT_PATH
        )
    spec = importlib.util.spec_from_file_location(
        "pc_cleaner_agent", _AGENT_PATH
    )
    module = importlib.util.module_from_spec(spec)
    # Module-level code only defines constants/functions; main() is
    # guarded by `if __name__ == "__main__"`, so nothing runs here.
    spec.loader.exec_module(module)
    return module


_core = _load_agent_module()

# ---------------------------------------------------------------------------
# Re-exports — read-only diagnostics
# ---------------------------------------------------------------------------
get_ram_info = _core.get_ram_info
get_cpu_info = _core.get_cpu_info  # public fn: returns percent (unwraps _native_cpu_info tuple)
get_disk_info = _core.get_disk_info
get_os_version = _core._get_os_version
get_installed_apps = _core.get_installed_apps
get_startup_apps = _core.get_startup_apps
get_recycle_bin_info = _core.get_recycle_bin_info
find_duplicates = _core.find_duplicates
get_network_info = _core.get_network_info
get_dns_info = _core.get_dns_info
get_security_status = _core.get_security_status
get_disk_health = _core.get_disk_health
get_battery_info = _core.get_battery_info
get_windows_update_status = _core.get_windows_update_status
get_wifi_info = _core.get_wifi_info
test_connectivity = _core.test_connectivity
get_browser_storage_info = _core.get_browser_storage_info

# ---------------------------------------------------------------------------
# Re-exports — safe operations
# ---------------------------------------------------------------------------
run_scan = _core.run_scan
run_cleanup = _core.run_cleanup
CANCELLED_OPERATIONS = _core.CANCELLED_OPERATIONS
is_path_allowed = _core.is_path_allowed
is_path_blocked = _core.is_path_blocked
detect_locked_file = _core.detect_locked_file

# Version passthrough
VERSION = getattr(_core, "VERSION", "2.0.0")
