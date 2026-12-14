import './textDecoder'; // before GLTFLoader parses the model on a phone
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Component, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { LoadingMark } from '../ui/LoadingMark';
import { colors } from '../ui/theme';
import { MODEL_SOURCE, TEXTURE_NAMES, TEXTURE_SOURCES } from './assets';
import { fingerInstruction, type Fingering } from './fingering';
import { instruction, type Guidance } from './guidance';
import { OrbitInput, ViolinRig, type RigInputs } from './ViolinRig';

export interface Violin3DViewProps {
  guidance: Guidance | null;
  /** Pinned string to show while nothing is heard. */
  idleString: string | null;
  /** 0..1 input loudness. */
  loudness: number;
  /** Tuning-state colour for the string and the arrow. */
  color: string;
  /** Strings with a fine tuner on the player's violin. */
  fineTuner: Record<string, boolean>;
  /** Western (chin-held) or Carnatic (seated) overview. */
  posture?: 'western' | 'carnatic';
  /** Called if WebGL is unavailable, so the screen can fall back to the gauge. */
  onUnavailable?: () => void;
  /** Stops rendering (e.g. while another tab is shown). */
  paused?: boolean;
  /** A fingered note: where it is played, shown with markers on the fingerboard. */
  fingering?: Fingering | null;
}

/**
 * The 3D tuning view: shows which peg or fine tuner to turn, and which way.
 * While notes are played it shows where each one is stopped on the fingerboard.
 */
export default function Violin3DView(props: Violin3DViewProps) {
  const { guidance, idleString, loudness, color, fineTuner, posture = 'western', onUnavailable, paused = false, fingering = null } = props;
  const orbit = useMemo(() => new OrbitInput(), []);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  // Drag anywhere on the card to look around; the view eases back afterwards.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: () => orbit.grab(),
        onPanResponderMove: (_, g) => orbit.drag(g.dx, g.dy),
        onPanResponderRelease: () => orbit.release(),
        onPanResponderTerminate: () => orbit.release(),
      }),
    [orbit],
  );

  const inputs = useMemo<RigInputs>(
    () => ({ guidance, idleString, loudness, color, fineTuner, posture, fingering }),
    [guidance, idleString, loudness, color, fineTuner, posture, fingering],
  );
  const text = !guidance && fingering ? fingerInstruction(fingering) : instruction(guidance, idleString);

  return (
    <View style={styles.wrap} {...pan.panHandlers}>
      <GLBoundary onError={onUnavailable}>
        <Canvas
          style={{ flex: 1 }}
          frameloop={paused ? 'never' : 'always'}
          camera={{ fov: 28, near: 1, far: 500, position: [0, 0, 150] }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.NeutralToneMapping;
            gl.toneMappingExposure = 0.95;
          }}
        >
          <color attach="background" args={[colors.surface]} />
          <Suspense fallback={null}>
            <ViolinStage inputs={inputs} orbit={orbit} onReady={onReady} />
          </Suspense>
        </Canvas>
      </GLBoundary>

      <View pointerEvents="none" style={styles.overlay} accessibilityLiveRegion="polite">
        <Text style={[styles.title, { color: guidance || fingering ? color : colors.text }]}>{text.title}</Text>
        <Text style={styles.detail}>{text.detail}</Text>
      </View>
      {!ready ? <LoadingMark label="Loading violin…" /> : null}
    </View>
  );
}

function ViolinStage({ inputs, orbit, onReady }: { inputs: RigInputs; orbit: OrbitInput; onReady: () => void }) {
  const gltf = useLoader(GLTFLoader, MODEL_SOURCE);
  const textures = useLoader(THREE.TextureLoader, TEXTURE_SOURCES);
  const gl = useThree((s) => s.gl);

  const rig = useMemo(() => {
    const byMaterial: Record<string, THREE.Texture> = {};
    TEXTURE_NAMES.forEach((name, i) => (byMaterial[name] = textures[i]));
    return new ViolinRig(gltf.scene, byMaterial, gl.capabilities.getMaxAnisotropy());
  }, [gltf, textures, gl]);

  useEffect(() => rig.setInputs(inputs), [rig, inputs]);
  useEffect(() => onReady(), [rig, onReady]);
  useFrame((state, dt) => rig.update(state.camera as THREE.PerspectiveCamera, dt, state.clock.elapsedTime, orbit));

  return <primitive object={rig.root} />;
}

class GLBoundary extends Component<{ children: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('Naada 3D view failed', error);
    this.props.onError?.();
  }

  render() {
    if (this.state.failed) {
      return <Text style={styles.loading}>The 3D violin isn’t available on this device.</Text>;
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  overlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    maxWidth: '92%',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 16,
    backgroundColor: 'rgba(11,8,6,0.62)',
  },
  title: { fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
  detail: { color: colors.textDim, fontSize: 13 },
  loading: {
    position: 'absolute',
    bottom: 18,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: colors.textFaint,
    fontSize: 13,
  },
});
