import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

/**
 * Whether this installed app can show the 3D violin.
 *
 * The first Android builds (app version 1.0.0) were shrunk by R8, which
 * stripped the constructor Expo uses to create expo-gl's GLView, so showing
 * the 3D violin crashed the app. Those builds show the gauge instead. From
 * 1.0.1 the APK is built without R8 shrinking and the 3D view works.
 */
export const CAN_SHOW_3D = !(Platform.OS === 'android' && Updates.runtimeVersion === '1.0.0');
