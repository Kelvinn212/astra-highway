<h1 align="center">Astra Highway</h1>

<p align="center">Mayaminin Brikell məhəlləsini xatırladan beşzolaqlı yolda Astra GT ilə günbatımına doğru sür.</p>

<p align="center">
  <strong><a href="https://kelvinn212.github.io/astra-highway/">Brauzerdə oyna</a></strong>
  &nbsp;&nbsp;&nbsp;
  <a href="README.md">English</a>
</p>

<a href="https://kelvinn212.github.io/astra-highway/"><img src="docs/images/brickell.jpg" width="100%" alt="Qırmızı Astra GT gün batanda Brikell prospektinə yaxınlaşır"></a>

<p align="center">
  <a href="docs/images/near-miss.jpg"><img src="docs/images/near-miss.jpg" width="49%" alt="Astra GT 181 km/saat sürətlə mavi avtomobili ötür"></a>
  <a href="docs/images/overpass.jpg"><img src="docs/images/overpass.jpg" width="49%" alt="Körpüyə çatanda xal əmsalı səkkizə yüksəlib"></a>
</p>

## Necə oynamalı

Başlamaq üçün **W** düyməsini və ya ekranda **Gas** düyməsini basılı saxla. Yolun sonu yoxdur. **90 km/saatdan** yüksək sürətlə başqa maşının yanından ona toxunmadan çox yaxın keçəndə əlavə xal qazanırsan. Növbəti beş saniyədə eyni manevri təkrarlasan, xal əmsalı **×8**-ə qədər yüksəlir. Toqquşanda əmsal yenidən ×1 olur və 150-yə qədər xal itirirsən.

| Hərəkət | Klaviatura | Sensor ekran |
| --- | --- | --- |
| Sürətlənmək | W və ya yuxarı ox | Gas |
| Sola və sağa dönmək | A / D və ya sol / sağ ox | Sol / sağ ox |
| Əyləci basmaq | S, aşağı ox və ya boşluq | Brake |
| Fasilə vermək | Esc və ya P | Fasilə düyməsi |
| Səsi açmaq və bağlamaq | M | Dinamik işarəsi |

Telefonda bir baş barmağınla istiqaməti, digəri ilə pedalları idarə et. Oyun həm [üfüqi](verification/landscape.png), həm də [şaquli](verification/phone.png) ekranda işləyir. [Ayarlarda](verification/settings.png) səsi, kölgələri və qrafikanı dəyişə bilərsən. **Auto** rejimi qrafikanı kadr tezliyinə uyğunlaşdırır. İstəsən, Low, Medium, High və ya Ultra rejimini özün seç.

## Kompüterdə işə salmaq

Node.js 22.13 və ya daha yeni versiya, npm və WebGL 2 dəstəkləyən brauzer lazımdır. Avtomobil modeli və teksturalar layihəyə daxildir.

```sh
git clone https://github.com/Kelvinn212/astra-highway.git
cd astra-highway
npm ci
npm run dev
```

Vite-ın terminalda göstərdiyi ünvanı aç. `npm test` sürüş testlərini işə salır. `npm run build` yayıma hazır faylları `dist/` qovluğuna yazır.

## Oyun necə işləyir

Simulyasiya yoldakı 48 avtomobilin hərəkətini saniyədə 120 dəfə hesablayır. Three.js yol hissələrini təkrar istifadə edir. Web Audio mühərrikin və yanından keçən avtomobillərin səsini yaradır. [Texniki qeydlərdə](docs/engineering.md) kodun quruluşu, modellərin hazırlanması, brauzer testləri və performans ölçmələri ingiliscə verilib.

## Lisenziya

[MIT](LICENSE) © 2026 Kelvinn212. Kitabxanaların və şriftlərin [öz lisenziyaları](public/licenses) qüvvədədir.
