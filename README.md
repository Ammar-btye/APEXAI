# Apex Racing

**A browser-based multiplayer racing simulator powered by realistic vehicle physics and real-time networking.**

## Overview

Apex Racing is a competitive online racing simulator featuring vehicles from different motorsport categories, including Formula One, GT3 and NASCAR. Players can compete against others online or create private racing sessions with friends.

Unlike traditional arcade racing games, Apex Racing aims to replicate real-world vehicle characteristics through a custom physics engine, providing a distinct driving experience for each racing category.

## Key Features

### Vehicle Physics Engine
- Custom physics engine written in C/C++ and compiled to WebAssembly.
- Vehicle-specific acceleration, braking and handling.
- Aerodynamic drag and downforce modelling.
- Torque curves and realistic gear ratios.
- Tire grip, degradation and fuel consumption.
- Collision detection and weight transfer.

### Multiplayer Racing
- Real-time online racing for up to eight players.
- Private racing lobbies with invitation codes.
- Server-authoritative game state.
- Client-side prediction and server reconciliation.
- Network latency compensation.
- Server-side validation to prevent cheating.

### Racing Categories
- **Formula One:** High downforce, rapid acceleration and precise cornering.
- **GT3:** Balanced performance, heavier vehicles and endurance-oriented handling.
- **NASCAR:** High-speed racing with distinct weight and handling characteristics.

### Race Experience
- Interactive 3D racing circuits.
- Manual transmission system.
- Real-time speed, RPM and gear indicators.
- Lap timing and sector tracking.
- Race leaderboards and performance statistics.
- Dynamic weather and track conditions.

## Controls

| Key | Action |
|---|---|
| W | Accelerate |
| S | Brake / Reverse |
| A | Steer left |
| D | Steer right |
| E | Shift up |
| Q | Shift down |
| Space | Handbrake, where applicable |
| C | Change camera |
| Esc | Open menu |

## Technology Stack

| Technology | Purpose |
|---|---|
| C/C++ | Custom vehicle physics engine |
| WebAssembly | Browser-based physics execution |
| Three.js | 3D rendering |
| TypeScript | Client-side game logic |
| Next.js | Web application and user interface |
| Node.js | Multiplayer game server |
| WebSockets | Real-time communication |
| Redis | Lobby and session management |
| PostgreSQL | Player profiles and race statistics |
| Docker | Containerization |
| GitHub Actions | CI/CD and automated testing |

## System Architecture

```text
              Browser Client
                    |
       +------------+------------+
       |                         |
  Three.js Renderer       WebAssembly Engine
       |                    C/C++ Physics
       |                         |
       +------------+------------+
                    |
            WebSocket Connection
                    |
        Authoritative Game Server
                    |
       +------------+------------+
       |                         |
     Redis                   PostgreSQL
  Lobby Management         Player Statistics
```

## Engineering Objectives

- Develop a computationally efficient vehicle physics engine.
- Maintain consistent simulation states across multiple clients.
- Minimize network latency and synchronization errors.
- Implement distinct vehicle behaviour using real-world specifications.
- Maintain stable rendering performance during multiplayer sessions.
- Benchmark physics calculations, memory consumption and network performance.

## Performance Targets

| Metric | Target |
|---|---|
| Rendering performance | 60 FPS |
| Server simulation rate | 60 Hz |
| Physics simulation rate | 120 Hz |
| Players per lobby | 8 |
| Network update rate | 20–30 Hz |
| Physics computation | Under 4 ms per step |

These are development targets and will be validated through benchmarking.

## Development Roadmap

### Phase 1 — Core Racing Engine
- [ ] Implement vehicle physics.
- [ ] Develop acceleration, braking and steering mechanics.
- [ ] Implement manual transmission.
- [ ] Compile physics engine to WebAssembly.

### Phase 2 — 3D Racing Environment
- [ ] Integrate Three.js.
- [ ] Implement vehicle models.
- [ ] Develop the initial racing circuit.
- [ ] Implement collision detection.
- [ ] Create the racing HUD.

### Phase 3 — Multiplayer Infrastructure
- [ ] Develop authoritative game server.
- [ ] Implement WebSocket communication.
- [ ] Create private lobbies and invitation codes.
- [ ] Implement client-side prediction.
- [ ] Implement server reconciliation and interpolation.

### Phase 4 — Racing Expansion
- [ ] Introduce Formula One vehicles.
- [ ] Introduce GT3 vehicles.
- [ ] Introduce NASCAR vehicles.
- [ ] Implement tire degradation and fuel consumption.
- [ ] Introduce dynamic weather.

### Phase 5 — Testing and Deployment
- [ ] Unit and integration testing.
- [ ] Physics engine benchmarking.
- [ ] Multiplayer load testing.
- [ ] Network performance optimization.
- [ ] CI/CD pipeline.
- [ ] Production deployment.

## Future Improvements

- Autonomous racing opponents.
- Competitive matchmaking.
- Ranked multiplayer championships.
- Custom vehicle setups.
- Race replay and telemetry analysis.
- Procedurally generated racing circuits.
- Steering wheel and controller support.

## Project Status

**Planned — Initial development phase.**

## Author

**Syed Ammar Hassan**

Computer Science — University of Central Florida

## Disclaimer

Apex Racing is an independent educational software engineering project and is not affiliated with Formula One, NASCAR, FIA or any vehicle manufacturer. Third-party vehicle models, branding and circuit assets must be appropriately licensed.
