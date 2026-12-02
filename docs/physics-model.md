# How the flight model works

State as of 16 November 2026 (end of the "flight core" phase). Code: `packages/flight-core/src`. Aircraft numbers: `data/aircraft/trainer.json`; where each one comes from: [physics-sources.md](physics-sources.md). Comparison with the flight manual: [validation-step1.md](validation-step1.md).

## 1. Overview

- The core is plain JavaScript with no dependencies. It knows nothing about the browser or the renderer, and works the same in the browser, in a worker thread and in Node.
- The aircraft is one rigid body with six degrees of freedom.
- The simulation step is fixed: 240 times per second, regardless of the frame rate.
- There is no randomness: turbulence comes from a generator with a fixed seed. The same inputs give the same flight.
- The whole simulation state is saved as one object and restored from it (`serialize` / `restore`).
- Control goes through one interface: `setControls()`, `step()`, `getState()`. The tests and the test pilot use it; the keyboard, the gamepad and agents will use it too.

## 2. Axes and units

- Inside the core, SI only: metres, kilograms, seconds, radians.
- Aircraft body axes: X forward, Y right, Z down. The origin is at the centre of mass.
- World: north, east, down (local plane). Altitude is minus the "down" coordinate.
- Orientation is a quaternion that turns vectors from aircraft axes into world axes.
- The renderer (three.js) uses "Y up" axes; the conversion will be in the client, the core does not know about it.
- Command signs: pitch "+" is stick back, nose up; roll "+" is right; yaw "+" is nose right.

## 3. Motion and integration

- Rigid-body equations: forces change velocity, moments change angular velocity (Euler equations with gyroscopic terms, inertia tensor with Ixz).
- The integrator is semi-implicit Euler: velocities are updated first, then position and orientation using the new velocities.
- Why this and not Runge-Kutta 4: forces are computed once per step instead of four times, and when the landing gear touches the ground (stiff springs, friction with a limit) the semi-implicit scheme is more stable. Accuracy comes from the 240 Hz rate.
- Linear velocity is integrated in world axes and then converted back to aircraft axes. The first version integrated it in rotating axes and gained about 1% energy in 20 seconds of tumbling; a test caught this and the scheme was fixed.
- Checks (autotests): a free body in vacuum keeps energy and angular momentum (drift under 0.2% and 2% over 20 s of tumbling); a manoeuvre with half the step gives the same result (altitude within 0.5 m, speed within 0.1 m/s).

## 4. Atmosphere and wind

- Standard atmosphere: temperature, pressure and density by altitude (troposphere and the isothermal layer above 11 km). Density affects both aerodynamics and engine power.
- Wind: a constant part in world axes plus gusts. The gusts are a simplified Dryden model (three white-noise filters, intensity and scale depend on height above ground); the strength is set by a lever from 0 to 1.
- Simplifications: gusts are applied directly in aircraft axes; rotational components of gusts and wind shear near the ground are not modelled; above 300 m the gust parameters are constant.

## 5. Aerodynamics

The approach is the same as in JSBSim: force and moment coefficients are sums of terms, each with its own number from the aircraft file.

- From the airspeed vector the angle of attack, the sideslip angle and the dynamic pressure are found.
- **Lift:** a table by angle of attack (with a section after the stall out to ±180°), plus increments from flaps, from the elevator, from pitch rate and from the rate of change of angle of attack.
- **Drag:** a constant part, an induced part (grows as the square of lift), flaps, separation drag at high angles, the elevator, sideslip.
- **Side force and three moments** (roll, pitch, yaw): linear terms from sideslip, angular rates and control deflections.
- **Ground effect:** below one wingspan of height, induced drag falls (up to two times at the very ground) and lift grows (up to 20%). Tables from JSBSim.
- **Stall:** after the critical angle, lift falls by a table; after a deep stall it returns along the lower curve (hysteresis). The warning triggers early, by angle of attack.
- **Wing stall:** the two half-wings are computed at their own local angles of attack. Before the stall this changes nothing, and past the stall roll damping disappears and autorotation appears. Switched on by a setting.
- The aerodynamic force is applied at wing height (0.59 m above the centre of mass), which gives the effects natural for a high-wing aircraft.

Simplifications:

- The spin is conditional: there is no honest blade-element model of the wing.
- Flaps do not change the critical angle, they only add constant increments.
- Beyond ±20° of sideslip the side coefficients "freeze".
- Air compressibility is ignored (speeds are low).
- In a lateral or very slow flow (crosswind while parked) the terms from the rate of change of angle of attack are switched off: the angle has no meaning there.

## 6. Engine and propeller

- **Engine:** full-throttle torque by a curve of RPM, multiplied by an altitude correction (Gagg-Farrar formula); friction grows with RPM. With the throttle closed the air flow is roughly constant, so the idle torque falls as RPM rises.
- **Fixed-pitch propeller:** thrust and absorbed power by coefficient tables of the advance ratio. RPM comes out of the balance of engine and propeller torque.
- In a glide at low throttle the airflow spins the propeller itself, and the propeller brakes the aircraft.
- **Propeller side effects** (one common lever from 0 to 1): reaction torque; gyroscopic moment; shift of the thrust centre at angles of attack (P-factor); the swirling slipstream pushing on the fin; the slipstream blowing over the elevator and rudder.
- So that the aircraft does not roll in cruise, the file sets small constant aileron and rudder deflections, like trim tabs on a real aircraft.

Simplifications: no mixture, magnetos, starting or engine failures; temperature is not modelled.

## 7. Landing gear and ground

- The core does not know what the world is made of. It asks the world for the height and the surface type under a point: asphalt, grass, sand, snow or water. Water is a full surface type. Together with the point the core reports its altitude; this is needed for floating islands: under an island the answer is "sea below", above it "island ground".
- Each strut is a spring with a damper; the force acts only in compression, the travel is limited.
- **Tyres:** a "brush" model. Each wheel has an elastic displacement of the contact patch along and across. It gives real static friction (the aircraft stands on the parking brake at full throttle and does not creep), lateral slip and breakaway into skidding when grip is exceeded.
- Separate brakes, a parking brake, a steerable nose wheel. Rolling, braking and lateral friction are separate for asphalt and grass.
- **Structure points:** wingtips, tail, belly, propeller. Touching the ground with them is a crash if the impact is stronger than a threshold; touching with the propeller is always a crash.

Simplifications: the ground under the wheels is treated as locally horizontal (terrain slope is not included in the reaction force); grass roughness is only through friction.

## 8. Crashes

Causes: hard landing (vertical touchdown speed above 3.05 m/s), strut overload, structure impact, propeller impact, touching water, exceeding the breaking load factor in the air. All thresholds are in the aircraft file and are multiplied by a common "damage tolerance"; this is groundwork for the ease lever. After a crash the simulation stops and reports the cause.

## 9. Auxiliary parts

- **Trim solver:** for a given speed and altitude it finds the angle of attack, elevator, throttle and RPM of steady flight (or the flight path angle at fixed throttle). Used for starting "in the air" and in tests.
- **Test pilot** (`tools/testpilot`): an autopilot that flies only through the public interface. It performs a takeoff and a landing by the technique from the manual and a full circuit over the airfield, and writes telemetry to CSV.

## 10. Measurements

- One physics step in Node: about 1.6 microseconds, that is 0.007 ms per frame at 60 frames per second (target: under 1 ms). In the browser it will be measured in the client phase.
- Memory: over 500 thousand steps the heap grew by 0.35 MB in the air and 1.5 MB on the ground (about 1-3 bytes per step); no arrays or objects are created in a step.
- The full set of autotests (29, including the comparison with the manual and three circuit flights) runs in about a second.

## 11. Assist layer (the realism lever)

The core always computes the full physics. Ease of flight comes from a separate layer (`packages/flight-core/src/assists.js`) that sits between the pilot and the controls: it reads the pilot's actions and the aircraft state and returns corrected actions. The aircraft numbers are not touched for the sake of ease.

- Assists: turn auto-coordination, pitch and roll dampers, wings-level return, angle-of-attack limiter (it also stops the nose from being pulled up on the takeoff run), auto-trim, ground assist (holding the runway centreline).
- Each has its own strength from 0 to 1. The common "Realism 0-100" slider only sets them all at once: the values are taken from four presets in `data/presets` ("Arcade" 0, "Easy" 35, "Realistic" 75, "Hardcore" 100) and are smoothly blended between them.
- The same slider sets the core settings (strength of propeller effects, turbulence, damage tolerance, wing stall) and the stick sensitivity.
- **Landing assist** (`landingAssist`): the allowed vertical descent rate depends on height above the surface: 0.7 m/s at the surface plus 0.2 m/s per metre. Exceeding it takes the stick from the pilot toward "back" (fully at 10 m/s excess) and raises the held nose attitude. Below 40 m the angle-of-attack limit for the assists is moved from "3° before the stall warning" to "just above the warning", so that there is enough lift for the flare. The nose attitude held when the stick is released is limited to 11° down.
- The layer is deterministic and is saved together with the simulation state, so a recorded flight replays exactly with any assists.

## 12. Two aircraft and what was added to the core for the second

- **Trainer** (`data/aircraft/trainer.json`): a model checked against the flight manual.
- **Vagabond** (`data/aircraft/vagabond.json`): a light and fast game aircraft, not a model of a real one: half the weight and three times the speed. The shape of the lift curve, ground effect and some derivatives are inherited from Trainer; the rest is our choice, recorded in its `sources` section.

So that a second aircraft is possible without changing code for it, two general mechanisms were added to the core, switched on by data:

- **"Turbine" engine type** (`engine.type`): thrust follows the throttle with a lag, falls with air density and hardly depends on speed; with the throttle closed a braking force is added. For the piston engine everything stays as before.
- **Control load** (`controls.loadLimit`): above a given dynamic pressure the stick deflects the elevator less (proportionally, so that the maximum load factor stays roughly constant), and the ailerons and rudder less by the square root (so that the roll rate stays roughly constant). The trim is not limited by this. The mechanism is off for Trainer.

The pitch assists were reworked after the first test flight: instead of accumulating trim, they hold the nose attitude with an angle-of-attack guard; the angle-of-attack limiter limits the stick together with the trim.

## 13. Floats and water

Contact points of a vehicle are of three kinds: wheel, structure point and **float** (`type: "float"` in the aircraft file). Vagabond has two floats with four points each and four wheels in float slots.

On a hard surface the wheels work and the floats do not touch it. On water it is the other way round: wheels get wet with no consequence, the floats work. What is computed at each float point:

- **Buoyancy:** the force grows with the immersion depth of the point until the float goes fully under water (`buoyancy`, `height`). Eight points give both the holding force and the restoring moments in roll and pitch.
- **Vertical damping** (`water.verticalDamping`): so that the aircraft does not bounce on water like a ball.
- **Planing** (`water.planing`): when moving forward, the water additionally lifts the float, the force grows with the square of speed. The share of each section is set by its `planing` field: for Vagabond from nose to stern 1.6 : 1.3 : 0.8 : 0.3, so when braking on water the nose does not dig in. The float comes out of the water, the wetted part and the drag shrink; this gives the drag "hump" on the takeoff run.
- **Water drag** along and across (`water.dragLong`, `water.dragLat`); across it is much larger: the float goes like a keel.
- **Water rudder** on the stern points (`waterRudder`, `water.rudder`): works from the pedals.
- **Anchor:** the parking brake on water at low speed stops the motion.

Crashes on water: the first touch with a vertical speed above the gear threshold, a touch speed above `water.impactSpeedMax`, touching water with the propeller, touching with a wing or fuselage at speed. A vehicle without floats (Trainer) crashes at any touch of water, as before.

The water height under a point comes from the world. In the game it is the sum of four waves (`packages/client/src/world/waves.js`); the ocean shader draws the same waves. The wave time is the simulation time, so a recording of a flight from water repeats exactly.

The float numbers are our choice for a game aircraft, not checked against a real seaplane.

## 14. A world of islands

The client gives the world to the core (`packages/client/src/world/archipelago-world.js`). The islands are described in `data/worlds/archipelago.json`; the terrain of each is built from a seed in this description, the same in the browser and in Node, so the autotests fly in the same world as the player.

- An island in the sea: a height map; below the wave level it is water.
- A floating island: a height map of the top plus a thickness map. Above the top is island ground, below the bottom is the world under the island, between them is rock (touching it is an impact).
- Runways are levelled during generation; the surface type is taken from the runway description.

## 15. What is not in the core

- The terrain under the wheels is treated as locally horizontal; the world is already real though: an island from a height map, with the same surface query.
- Water does not drift or turn the vehicle: a wave gives only the surface height, there are no currents.
