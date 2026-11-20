import React, { useState, useSyncExternalStore } from "react";
import { Button } from "antd";
import { IconVideo } from "@tabler/icons-react";
import { toast } from "react-toastify";
import { Tooltip } from "@entrypoints/shared/components/Tooltip";
import {
  getGifRecorderState,
  GifRecorderPhase,
  subscribeGifRecorder,
} from "@entrypoints/shared/gifRecording/client";
import { startManualRecording } from "@entrypoints/shared/gifRecording/manualRecorder";
import { ManualStartResult } from "@entrypoints/shared/gifRecording/types";

/**
 * Starts recording the user's own clicks on the page as a GIF. The extension's UI is hidden while it records,
 * so there is no Stop button here: the Stop button is the toolbar icon, marked "REC" meanwhile. It (or Esc) stops
 * the recording and saves the GIF. Sized to sit in a row
 * beside "Start recording": each takes half of it.
 */
export const ManualGifRecorder: React.FC = () => {
  const recorder = useSyncExternalStore(subscribeGifRecorder, getGifRecorderState);
  const [starting, setStarting] = useState(false);
  const busy = recorder.phase !== GifRecorderPhase.IDLE;

  const start = async () => {
    setStarting(true);
    const result = await startManualRecording();
    setStarting(false);
    if (result === ManualStartResult.FAILED) toast.error("The GIF recording could not start");
  };

  return (
    <Tooltip title="Click around the page, then press Esc or click the extension icon: saves a GIF with the cursor and your clicks" placement="top">
      <Button
        icon={
          <span className="flex items-center">
            <IconVideo size={18} />
          </span>
        }
        onClick={start}
        loading={starting}
        disabled={busy}
        style={{ fontWeight: 600, flex: 1 }}
      >
        Record clicks as GIF
      </Button>
    </Tooltip>
  );
};
