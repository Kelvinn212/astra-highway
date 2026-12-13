<h1 align="center">Astra Highway</h1>

<p align="center">Drive the Astra GT through five lanes of sunset traffic on a highway inspired by Miami’s Brickell district.</p>

<p align="center">
  <strong><a href="https://kelvinn212.github.io/astra-highway/">Play in your browser</a></strong>
  &nbsp;&nbsp;&nbsp;
  <a href="README.az.md">Azərbaycanca</a>
</p>

<a href="https://kelvinn212.github.io/astra-highway/"><img src="docs/images/brickell.jpg" width="100%" alt="The red Astra GT approaching the Brickell Avenue sign at sunset"></a>

<p align="center">
  <a href="docs/images/near-miss.jpg"><img src="docs/images/near-miss.jpg" width="49%" alt="Passing a blue coupe at 181 km/h for a 200-point near miss"></a>
  <a href="docs/images/overpass.jpg"><img src="docs/images/overpass.jpg" width="49%" alt="Approaching an overpass at 272 km/h with an eightfold multiplier"></a>
</p>

## How to play

Hold **W** or **Gas** to start. The road runs forever. Pass close to another car above **90 km/h** without touching it to score a near miss. Score another near miss within five seconds to build a combo up to **×8**. A collision breaks the streak and costs up to 150 points.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W or Up | Gas |
| Steer | A / D or Left / Right | Left / Right |
| Brake | S, Down or Space | Brake |
| Pause | Esc or P | Pause |
| Mute | M | Speaker |

On a phone, use one thumb to steer and the other for the pedals. See the [landscape](verification/landscape.png) and [portrait](verification/phone.png) layouts. [Settings](verification/settings.png) lets you adjust sound, shadows and graphics. Leave graphics on **Auto** to adapt to frame rate, or choose Low, Medium, High or Ultra.

## Run locally

Use Node.js 22.13 or newer, npm and a browser with WebGL 2. The car model and textures are included.

```sh
git clone https://github.com/Kelvinn212/astra-highway.git
cd astra-highway
npm ci
npm run dev
```

Open the URL printed by Vite. Run `npm test` for the driving tests or `npm run build` to create a static build in `dist/`.

## Inside the game

A 120 Hz simulation drives 48 traffic vehicles. Three.js draws the highway in reusable sections, and Web Audio synthesizes the engine and passing cars. See the [engineering notes](docs/engineering.md) for a guide to the TypeScript modules, asset generators, browser tests and measured performance.

## License

[MIT](LICENSE) © 2026 Kelvinn212. Bundled libraries and typefaces retain their [original licenses](public/licenses).
