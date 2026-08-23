import React, { useEffect } from 'react';
import { DataExplorer } from '../../data/DataExplorer';
import { useFullViewer } from '../FullViewerContext';

export const ExplorerLens: React.FC = () => {
  const { sqliteNavigateRequest, clearSqliteNavigateRequest } = useFullViewer();

  // Consume deep-links from dashboard integrity rows, then clear so a
  // re-click on the same row re-triggers navigation.
  useEffect(() => {
    if (sqliteNavigateRequest) {
      clearSqliteNavigateRequest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sqliteNavigateRequest?.ts]);

  return (
    <div className="h-full">
      <DataExplorer
        initialSource={sqliteNavigateRequest ? 'sqlite-browser' : undefined}
        initialSqliteBrowserState={
          sqliteNavigateRequest
            ? {
                tableName: sqliteNavigateRequest.tableName,
                filter: sqliteNavigateRequest.filter,
                issueType: sqliteNavigateRequest.issueType,
              }
            : undefined
        }
      />
    </div>
  );
};
