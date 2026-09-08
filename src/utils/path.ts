/**
 * Cross-platform path utilities for Windows/Unix compatibility
 */

/**
 * Split a file path into components, handling both Windows and Unix separators
 */
export function pathSplit(path: string): string[] {
  return path.split(/[/\\]/).filter(Boolean);
}

/**
 * Get the basename (last part) of a path
 */
export function pathBasename(path: string): string {
  const parts = pathSplit(path);
  return parts[parts.length - 1] || path;
}

/**
 * Get the directory name (path without basename)
 */
export function pathDirname(path: string): string {
  const lastSlash = path.lastIndexOf('/');
  const lastBackslash = path.lastIndexOf('\\');
  const lastPos = Math.max(lastSlash, lastBackslash);
  return lastPos > 0 ? path.substring(0, lastPos) : '';
}

/**
 * Get path depth (number of segments)
 */
export function pathDepth(path: string): number {
  return pathSplit(path).length;
}