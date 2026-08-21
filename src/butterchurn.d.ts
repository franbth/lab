declare module "butterchurn" {
  type Visualizer = {
    connectAudio: (node: AudioNode) => void
    loadPreset: (preset: object, blendTime: number) => void
    setRendererSize: (
      width: number,
      height: number,
      opts?: { pixelRatio?: number; textureRatio?: number },
    ) => void
    render: () => void
  }

  type Butterchurn = {
    createVisualizer: (
      audioContext: AudioContext,
      canvas: HTMLCanvasElement,
      opts: {
        width: number
        height: number
        pixelRatio?: number
        textureRatio?: number
      },
    ) => Visualizer
  }

  const butterchurn: Butterchurn
  export default butterchurn
}

declare module "butterchurn-presets" {
  type PresetPack = {
    getPresets: () => Record<string, object>
  }

  const presets: PresetPack
  export default presets
}
