proxy_pass http://sub2api:8080;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $connection_upgrade;
proxy_set_header X-Forwarded-Proto https;
# 覆写而非追加，避免客户端伪造来源地址。
proxy_set_header X-Forwarded-For $remote_addr;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header Forwarded "";
proxy_set_header True-Client-IP "";
proxy_set_header CF-Connecting-IP "";
proxy_set_header X-Request-ID $request_id;
proxy_read_timeout 900s;
proxy_send_timeout 900s;
proxy_buffering off;
proxy_cache off;
