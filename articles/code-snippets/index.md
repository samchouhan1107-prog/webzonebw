# Code Snippets

Reusable code snippets for common development and DevOps tasks.

---

## Published
October 27, 2026 | Read Time: 5 min | Category: Code

---

## JavaScript: Fetch with Retry

```javascript
async function fetchWithRetry(url, options = {}, retries = 3) {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.json();
        } catch (error) {
            if (i === retries - 1) throw error;
            await new Promise(r => setTimeout(r, 1000 * (i + 1)));
        }
    }
}
```

---

## Python: Directory Tree Walker

```python
import os

def walk_tree(path, prefix=""):
    items = sorted(os.listdir(path))
    for index, item in enumerate(items):
        is_last = index == len(items) - 1
        full_path = os.path.join(path, item)
        print(f"{prefix}{'└── ' if is_last else '├── '}{item}")
        if os.path.isdir(full_path):
            extension = "    " if is_last else "│   "
            walk_tree(full_path, prefix + extension)

walk_tree(".")
```

---

## Bash: System Health Check

```bash
#!/bin/bash
echo "=== System Health Check ==="
echo "Uptime: $(uptime -p)"
echo "Memory: $(free -h | awk '/Mem:/ {print $3"/"$2}')"
echo "Disk: $(df -h / | awk 'NR==2 {print $3"/"$2" ("$5")"}')"
echo "Load: $(cat /proc/loadavg | awk '{print $1","$2","$3}')"
echo "CPU Temp: $(cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null | awk '{printf "%.1f°C\n", $1/1000}')"
```

---

## SQL: Find Duplicate Records

```sql
SELECT email, COUNT(*) as count
FROM users
GROUP BY email
HAVING COUNT(*) > 1
ORDER BY count DESC;
```

---

## Docker: Prune Unused Resources

```bash
# Remove stopped containers
docker container prune -f

# Remove unused images
docker image prune -f

# Remove unused volumes
docker volume prune -f

# Remove unused networks
docker network prune -f

# Full system prune
docker system prune -af --volumes
```

---

## Git: Undo Last Commit (Keep Changes)

```bash
# Undo commit but keep changes staged
git reset --soft HEAD~1

# Undo commit and unstage changes
git reset --mixed HEAD~1
```

---

## Nginx: Rate Limiting Configuration

```nginx
limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;

server {
    location /api/ {
        limit_req zone=api burst=20 nodelay;
        proxy_pass http://backend;
    }
}
```
