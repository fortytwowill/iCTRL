import React from "react";
import { Composition, registerRoot } from "remotion";
import { Video1 } from "./Video1";
import { Video2 } from "./Video2";
import { Video3 } from "./Video3";
import { Video4 } from "./Video4";
import { Video5 } from "./Video5";
import { Video6 } from "./Video6";

export const videoConfigs = {
  Video1: { fps: 30, durationInFrames: 900, width: 1920, height: 1080 },
  Video2: { fps: 30, durationInFrames: 1350, width: 1920, height: 1080 },
  Video3: { fps: 30, durationInFrames: 1800, width: 1920, height: 1080 },
  Video4: { fps: 30, durationInFrames: 1200, width: 1920, height: 1080 },
  Video5: { fps: 30, durationInFrames: 1050, width: 1920, height: 1080 },
  Video6: { fps: 30, durationInFrames: 1350, width: 1920, height: 1080 },
};

const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Video1"
        component={Video1}
        durationInFrames={videoConfigs.Video1.durationInFrames}
        fps={videoConfigs.Video1.fps}
        width={videoConfigs.Video1.width}
        height={videoConfigs.Video1.height}
      />
      <Composition
        id="Video2"
        component={Video2}
        durationInFrames={videoConfigs.Video2.durationInFrames}
        fps={videoConfigs.Video2.fps}
        width={videoConfigs.Video2.width}
        height={videoConfigs.Video2.height}
      />
      <Composition
        id="Video3"
        component={Video3}
        durationInFrames={videoConfigs.Video3.durationInFrames}
        fps={videoConfigs.Video3.fps}
        width={videoConfigs.Video3.width}
        height={videoConfigs.Video3.height}
      />
      <Composition
        id="Video4"
        component={Video4}
        durationInFrames={videoConfigs.Video4.durationInFrames}
        fps={videoConfigs.Video4.fps}
        width={videoConfigs.Video4.width}
        height={videoConfigs.Video4.height}
      />
      <Composition
        id="Video5"
        component={Video5}
        durationInFrames={videoConfigs.Video5.durationInFrames}
        fps={videoConfigs.Video5.fps}
        width={videoConfigs.Video5.width}
        height={videoConfigs.Video5.height}
      />
      <Composition
        id="Video6"
        component={Video6}
        durationInFrames={videoConfigs.Video6.durationInFrames}
        fps={videoConfigs.Video6.fps}
        width={videoConfigs.Video6.width}
        height={videoConfigs.Video6.height}
      />
    </>
  );
};

registerRoot(RemotionRoot);
