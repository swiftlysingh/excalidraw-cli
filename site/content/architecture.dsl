# A small web app with a background worker
@direction TB
@spacing 60

[Web app @backgroundColor:#e5dbff] -> [API @backgroundColor:#d0ebff]
[API] -> [[Database @backgroundColor:#d3f9d8]]
[API] -> [Queue @backgroundColor:#fff3bf] -> [Worker @backgroundColor:#e5dbff]
[Worker] -> [[Database]]
