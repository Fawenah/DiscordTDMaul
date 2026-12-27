# Hosting proposal

Reviewed 2026-12-27 against the providers' official documentation. Prices are USD, exclude taxes and variable usage, and can change. No account, payment, resource or public deployment has been created.

Use one service/replica in a region near the players. The container, built client, health endpoint and explicit `PUBLIC_ORIGIN` configuration are prepared in this repository. A Linux VM with Docker/Podman and Caddy is another option if you already have a suitable host; administering that machine would remain your responsibility.

| Option | Current advertised entry point | Fit for this game |
| --- | --- | --- |
| Render Free web service | $0; 750 shared instance hours/month; sleeps after 15 minutes without inbound traffic and takes about a minute to wake | Useful for a first HTTPS/WSS connection check with no compute budget. Sleeping/restarting loses in-memory camps. [Free service limits](https://render.com/docs/free) |
| Render paid web service | From $7/month for 0.5 CPU / 512 MB; variable usage is additional | My preferred simple managed option for a scheduled playtest if spending is approved. Keeps the endpoint available, but restarts still end camps. [Official Node hosting prices](https://render.com/hosting/nodejs), [WebSocket lifecycle](https://render.com/docs/websocket) |
| Railway | Advertised Free tier includes $5 monthly usage credits with sleeping services; Hobby has a $5 minimum including $5 usage credits | Another managed container option. Resource usage and egress determine the bill; ensure the chosen service stays awake during sessions. [Official pricing](https://railway.com/pricing) |
| Fly.io | Free plan advertises $1 initial credit without a card, or $5 monthly usage with a card | Worth considering for VM-style control and region choice, with more operational setup. Credits cover compute and transfer; do not treat them as unlimited hosting. [Official free-plan limits](https://docs.fly.io/about/free-plan) |

Snapshot traffic has now been reduced locally. The next hosting choice remains Render Free for a brief external connection proof or its smallest paid web service for a scheduled group session. This is a proposal, not authorization to provision a service. Set a usage/spending limit and recheck the selected plan immediately before deployment.

## Measured baseline and implications

The saved [local baseline](load-baseline.json) used one Fork room, six SDK clients, 48 towers and up to 120 mixed creatures. Three seconds of warmup preceded a 10.007-second sample:

| Measurement | Result |
| --- | --- |
| Simulation frequency | 20.09 fixed steps/second |
| Simulation callback p95 / maximum since startup | 0.304 / 3.232 ms |
| Snapshot broadcasts in sample | 100, delivered 600 times |
| Aggregate loopback TCP outbound rate | 2795.68 KiB/s, about 2.73 MiB/s |
| Average per-client outbound rate | 465.95 KiB/s |
| Sustained dense-load traffic extrapolation | 9.60 GiB/hour across six clients |
| Process CPU including SDK clients | 6.09% of one core |
| Process RSS at end including SDK clients | 151.83 MiB |

This Windows/Node 24.18.0 loopback measurement is not a host capacity guarantee. CPU/RSS include the simulated clients; traffic excludes TLS; no browser rendering or internet latency was measured. The hourly projection assumes the dense checkpoint runs continuously, rather than representing an actual complete match. One busy room does not establish support for all 32 allowed rooms.

The original measurement exposed expensive repeated full snapshots. Protocol 12 now sends an initial/full recovery state followed by sequenced field changes, retaining the same update rate and simulation. The [optimized local report](load-optimized.json) repeats the same six-client/48-tower/120-creature checkpoint: 424.278 KiB/s combined TCP outbound, 70.713 KiB/s per client, 20.073 steps/second and 0.296 ms p95 simulation callback. This is an 84.8% reduction in outbound rate. During the measured window every delivery was a patch (600 total); all clients reconstructed identical complete state. The dense-load projection drops from 9.598 to 1.457 GiB/hour, still a sustained checkpoint rather than a full-match forecast. Compare actual egress to the host's current allowance; do not estimate hosting cost from CPU and memory alone.

The probe also exposed timer granularity reducing the old scheduler to roughly 16 steps/second on this machine. The server now uses the installed Colyseus fixed-timestep API at 20 Hz. Catch-up is bounded to five steps (250 ms) after an event-loop hitch, then excess backlog is dropped. Paused model steps consume scheduler time without advancing gameplay, preserving no-controller pause. The 500 ms lifecycle loop no longer duplicates active combat/intermission snapshots.

## Approval-ready deployment settings

When publication is explicitly approved, the concrete managed-service setup is:

- One Docker web service, one replica, Dockerfile at repository root.
- Health path `/health`; bind `HOST=0.0.0.0` and the provider-supplied `PORT`.
- `NODE_ENV=production`; set `PUBLIC_ORIGIN` to the exact assigned HTTPS service URL.
- Twenty-second termination grace; keep automatic sleeping off for scheduled sessions where the plan permits.
- No database, persistent disk, domain purchase, autoscaling or additional paid service for this in-memory MVP.
- Verify one two-browser session through the public HTTPS/WSS endpoint before inviting the full group. Then complete the separate-network acceptance checks in [the deployment guide](README.md).

The remaining local packaging gate is an actual container build/run: no container engine was available in this workspace. The same image should be tested using whichever of Docker Desktop or Podman Desktop you choose before calling the container verified.
