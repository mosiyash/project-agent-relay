// Thin project integration; tools remain in the installed npm package.
// Package-managed loader: keep project extensions in separate plugin files.
// Server tools and lifecycle hooks stay in the installed package.
import serverPlugin from "opencode-work-context/server";

export default serverPlugin.server;
