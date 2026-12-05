import { File } from 'expo-file-system';
import { bytesToBase64 } from './mime';

/** Shared files arrive as file:// URIs that expo-share-intent copied into the app's cache. */
export async function readFileBase64(path: string): Promise<string> {
  return bytesToBase64(new Uint8Array(await new File(path).arrayBuffer()));
}
