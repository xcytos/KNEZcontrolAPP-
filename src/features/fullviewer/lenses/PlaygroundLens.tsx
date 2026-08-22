import React from 'react';
import { PlaygroundContainer } from '../../../playgrounds/PlaygroundContainer';
import { useFullViewer } from '../FullViewerContext';

export const PlaygroundLens: React.FC = () => {
  const { sessionContext } = useFullViewer();
  return (
    <div className="h-full flex flex-col bg-zinc-950">
      <PlaygroundContainer currentSessionId={sessionContext.sessionId} />
    </div>
  );
};
