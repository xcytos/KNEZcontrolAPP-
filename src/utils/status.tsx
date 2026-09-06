import React from 'react';
import { Activity, Clock, CheckCircle, Pause } from 'lucide-react';

export type SessionStatus = 'active' | 'paused' | 'completed' | string;

export const getSessionStatusIcon = (status: SessionStatus): React.ReactNode => {
  switch (status) {
    case 'active':
      return <Activity className="w-4 h-4 text-green-400" />;
    case 'paused':
      return <Pause className="w-4 h-4 text-yellow-400" />;
    case 'completed':
      return <CheckCircle className="w-4 h-4 text-blue-400" />;
    default:
      return <Clock className="w-4 h-4 text-zinc-400" />;
  }
};

export const getSessionStatusColor = (status: SessionStatus): string => {
  switch (status) {
    case 'active':
      return 'border-green-700 bg-green-900/10';
    case 'paused':
      return 'border-yellow-700 bg-yellow-900/10';
    case 'completed':
      return 'border-blue-700 bg-blue-900/10';
    default:
      return 'border-zinc-700 bg-zinc-900/10';
  }
};

export const getSessionStatusLabel = (status: SessionStatus): string => {
  switch (status) {
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'completed':
      return 'Completed';
    default:
      return 'Unknown';
  }
};
