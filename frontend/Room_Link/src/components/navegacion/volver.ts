import { router, type Href } from 'expo-router';

export function volverA(destino: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(destino);
}
