# Home planner

A 3D furniture planner for one apartment, in the browser: walk around the flat, place real-size furniture, and
check that everything fits before you buy it. Built for someone furnishing a home, on desktop, tablet or phone.

## What it does

- **Draws the apartment in 3D** from a single JSON file: walls, doors, windows, rooms, fixed fixtures and ceiling
  lights. Until you store your own, it shows a made-up example apartment.
- **Five ways to look:** a top-down plan with measurements, a 3D orbit view, a view from inside the living room looking out of the window, walking
  through the flat at eye height (keyboard or on-screen arrows), and free flight.
- **Furniture at real size:** add pieces from a product catalogue (with their real sizes, finishes and prices) or
  from basic shapes, then drag, rotate, resize and recolour them. Real 3D models are used where the catalogue has
  them. Snap to grid (5 cm steps, 15 degree turns) and undo are built in.
- **Doors that open:** click a door to open it 45 degrees, 90 degrees, then as far as walls and furniture let it;
  one more click closes it.
- **Clash warnings:** pieces that overlap, or stand closer to each other or to a wall than a small minimum gap, are
  counted in the top bar.
- **Measuring tape** on the plan, snapping to wall faces, plus optional room dimensions, wall thicknesses, room
  areas and labels.
- **Real daylight:** the sun moves with the actual time of day for the apartment's location and the way its windows
  face, or you can fix the light to day or night.
- **Several designs:** save, rename, duplicate and delete layouts, pick the one that opens by default, and export a
  shopping list of everything placed as a CSV file.
- **Optional live layer:** when connected to a home lights service, it can show the real ceiling lights as they are
  now, the people its presence sensors see (standing, sitting or lying), what those sensors can see, and a timeline to
  replay the past week.

Anyone can open the planner and look around without signing in. Saving designs, and seeing where the apartment
actually is (its address, aerial photo and exact position), needs the owner's sign-in.

## How it works

- **Frontend:** React, three.js (through React Three Fiber and drei) and Zustand, built with Vite and TypeScript, in
  `frontend/`. On a phone it opens in a simpler look-only layout with the plan and the 3D view.
- **Backend:** Spring Boot (Java 25). It serves the built frontend and a small JSON API: designs
  (`/api/designs`), the default design, the apartment file (`/api/site.js`), the address and aerial photo
  (`/api/place`), and one start-up call that bundles what the page needs to open (`/api/start`).
- **Storage:** PostgreSQL holds the designs, the apartment file, the aerial photo and the address. Each design is
  stored as the frontend's layout JSON, unchanged.
- **Privacy:** everyone gets a neutral copy of the apartment (no name, position rounded to about 10 km, facing
  rounded to 45 degrees, no neighbouring buildings). The exact details are sent only to a signed-in visitor allowed
  to see them, and never cached.
- **Sign-in:** handled by a separate single sign-on service through the `auth-core` library (a git submodule). This
  app never sees a password; it reads the shared login cookie and asks the sign-in service what the visitor may do.
  `home:view` allows seeing the address, `home:edit` allows saving. `version-core` (also a submodule) adds the
  `/version` endpoint.
- **Product catalogue:** a JSON list of products, loaded from an address you configure, outside the app's code, so
  it can change without a new release. A tiny made-up sample ships in `frontend/public/sample-products.json`; the
  `Product` type in `frontend/src/lib/types.ts` describes the format.
- **Live layer:** the browser talks to the lights service directly (`/api/planner/sensors/*` and
  `/api/planner/lights/live` on it), with the visitor's own login cookie. Without that service the layer is simply
  absent and every ceiling light is drawn off.

## Running it

You need Java 25, Node.js 22 or newer with npm, and a PostgreSQL server.

```bash
git clone --recurse-submodules <this repo's URL>
cd home-app
./gradlew clean build --parallel
```

The build installs the frontend's packages, builds it, and packs it into one jar together with the backend.

Create a database and user (the defaults are a database `home_app` and user `home_app` on `localhost:5432`), then
start the app:

```bash
BASE_DOMAIN=localhost HOME_APP_DB_PASSWORD=<password> java -jar build/libs/home-app-1.0.0.jar
```

It listens on http://127.0.0.1:8230. Without a sign-in service running, every visitor is a signed-out visitor: you
can look around and move furniture, but not save. To work on the frontend with live reload, keep the jar running
and start Vite in `frontend/` with `npm run dev`; it forwards `/api` calls to port 8230.

`frontend/preview.html` is a development page that shows a single piece of furniture on its own (open it through
the Vite server); it is left out of the production build.

To use your own apartment, send its JSON file (same format as `src/main/resources/sample/apartment.json`) with
`PUT /api/site/apartment`, the aerial photo (a JPEG) with `PUT /api/site/aerial`, and the address with
`PUT /api/place`. All three need `home:edit`.

## Settings

Set these as environment variables (or as the matching Spring properties).

| Name | What it does | Default |
|---|---|---|
| `BASE_DOMAIN` | The domain the app and the sign-in service live under; the login cookie is shared under it. Use `localhost` locally. Required. | none |
| `HOME_APP_DB_URL` | The PostgreSQL connection address. | `jdbc:postgresql://localhost:5432/home_app` |
| `HOME_APP_DB_USER` | The database user. | `home_app` |
| `HOME_APP_DB_PASSWORD` | The database password. | empty |
| `HOME_CONTROL_URL` | The lights service the live layer reads, e.g. `https://home-control.example.org`. Empty turns the live layer off. | empty |
| `PRODUCTS_URL` | Where the product catalogue JSON is loaded from. | `/sample-products.json` |
| `SERVER_PORT` | The web port. | `8230` |
| `SERVER_ADDRESS` | The address it listens on; it expects a web server in front of it that handles HTTPS. | `127.0.0.1` |
| `MANAGEMENT_SERVER_PORT` | A separate port for the health check (`/actuator/health`), bound to 127.0.0.1. | same as the web port |

The sign-in library has a few more settings of its own (where the sign-in page lives when it is not at
`https://auth.<domain>/`, where to ask about a visitor's rights, how long to wait for an answer); they are listed in
the README of the `auth-core` submodule.

## Licence

MIT, see LICENSE.
