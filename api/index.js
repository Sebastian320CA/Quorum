// Función de Vercel: toda la API (/api/*) la atiende esta única función.
// Usa el bundle de la API (dist/serverless.js, generado por `npm run build`), que ya incluye
// el paquete interno @quorum/shared; las dependencias de npm las traza Vercel.
// La web compilada (apps/web/dist) la sirve Vercel como archivos estáticos.
export { default } from '../apps/api/dist/serverless.js';
