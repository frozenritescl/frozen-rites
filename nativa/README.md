# Frozen Rites para iPhone y Android

Es la misma app web de este repositorio, empaquetada con [Capacitor 8](https://capacitorjs.com/docs) y con funciones propias del teléfono.
**Todavía no está publicada.** La app que usan los testers es la de `../android` y no cambia con esto.

## Qué agrega sobre la web

- **Recuérdame:** el teléfono avisa el día antes y tres horas antes del concierto, sin internet. Si cambia la hora, el aviso se corrige al abrir la app.
- **Agenda sin internet:** la app trae la agenda y las letras adentro. Al abrir lee la página publicada y guarda los conciertos nuevos, sin pasar por la tienda.
- Compartir y agregar al calendario con el menú del teléfono, y botón Atrás en Android.
- Entrar con Google, Facebook o Apple usando el navegador del teléfono. En iPhone, Google y Facebook se muestran solo si Apple está activo (regla 4.8).
- No muestra el concurso ni las tiendas de ejemplo: Apple rechaza contenido de prueba (reglas 2.1 y 2.2).

## Cómo abrirla en el Mac

Necesita Node 22 y Xcode 26 o más nuevo.

```
cd nativa
npm ci
npm run ios      # abre Xcode: elegir el iPhone y tocar ▶
npm run android  # abre Android Studio
```

En Xcode, la primera vez: App → Signing & Capabilities → elegir el equipo (sirve un Apple ID gratis para probar en el iPhone propio).

`npm test` revisa la lógica. En cada pull request, GitHub compila las dos apps, las abre en un Android y un iPhone simulados y deja la foto en el registro.

## Archivos

| Qué | Dónde |
| --- | --- |
| Funciones del teléfono | `src/nativa.js`, `src/nativa.css` |
| Armado desde la web | `scripts/armar-www.mjs` (se detiene si `index.html` cambió de forma) |
| Bloqueo, suspensión y filtro de texto | `../supabase/moderacion.sql` y sus pruebas en `../supabase/pruebas` |

`www/` se genera: no se edita.

## Antes de publicar

1. **Supabase:** correr `supabase/moderacion.sql` y agregar `cl.frozenrites.app://login` en Authentication → URL Configuration → Redirect URLs.
2. **Correo con código:** la plantilla tiene que incluir `{{ .Token }}`. En la app el enlace del correo abre la web, no la app.
3. **Avisos a distancia:** faltan. Necesitan un proyecto de Firebase (Android), la cuenta de Apple (iPhone) y que la función `avisos` sepa mandarlos. **No reemplazar la app de Android antes de eso:** los avisos actuales dejan de llegar al actualizar.
4. **Entrar con Apple:** necesita la cuenta de desarrollador (US$99 al año). Se configura en Supabase y se activa con `apple: true` en `config.js`. Mientras tanto, en iPhone se entra con correo.
5. **Android:** usar la misma llave de subida. `versionCode` parte en 100. Al actualizar, la sesión no se traspasa: quien tenga cuenta entra de nuevo, y quien publicó sin cuenta aparece como una persona nueva.
6. **Fotos:** el filtro revisa texto, no imágenes. Las fotos dependen de los reportes.
7. **Concursos reales:** mostrar las bases y decir que Apple no participa (regla 5.3.2).
8. Capacitor 8 tiene mantención hasta el 30 de mayo de 2027. Capacitor 9 pide Xcode 27.

La página se arma desde `tpl.html`, que está fuera de este repositorio. Al unir este cambio hay que llevar ahí los mismos cambios de `index.html`, o el próximo armado los borra.
