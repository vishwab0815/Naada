/* eslint-disable @typescript-eslint/no-require-imports -- bundled binary assets */
import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

// Built by tools/blender/export_violin.py.
const MODEL = require('../../assets/models/violin.glb');

/** Baked wood textures, keyed by the material they belong to. */
const TEXTURES: Record<string, number> = {
  Naada_Top_Baked: require('../../assets/models/violin_top.jpg'),
  Naada_Back_Baked: require('../../assets/models/violin_back.jpg'),
  Naada_Ribs_Baked: require('../../assets/models/violin_ribs.jpg'),
  Naada_Neck_Baked: require('../../assets/models/violin_neck.jpg'),
  Naada_Bridge_Baked: require('../../assets/models/violin_bridge.jpg'),
};

/**
 * React Three Fiber's native loaders read bundled assets by module id
 * (through expo-asset); in the browser they need a URL.
 */
function source(mod: number): string {
  return Platform.OS === 'web' ? Asset.fromModule(mod).uri : (mod as unknown as string);
}

export const MODEL_SOURCE = source(MODEL);
export const TEXTURE_NAMES = Object.keys(TEXTURES);
export const TEXTURE_SOURCES = TEXTURE_NAMES.map((name) => source(TEXTURES[name]));
