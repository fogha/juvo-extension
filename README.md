# Juvo AI Chat Extension

An AI-powered chat assistant for VS Code with code context awareness and file writing capabilities.

## Features

- **AI Chat Interface**: Interactive chat with AI models (OpenAI GPT-4, Claude, etc.)
- **Code Context Awareness**: Automatically includes current file context in conversations
- **Multiple AI Models**: Support for GPT-4, GPT-3.5-turbo, Claude-3-sonnet, and Claude-3-haiku
- **Configurable Context**: Adjust how much context to include in conversations
- **File Integration**: Chat directly about your code with full context

## Getting Started

1. Install the extension
2. Set your API key in VS Code settings (search for "Juvo")
3. Open the command palette (`Cmd+Shift+P` / `Ctrl+Shift+P`)
4. Run "Juvo: Open AI Chat" or click the chat icon in the editor title bar

## Configuration

Go to VS Code Settings and search for "Juvo" to configure:

- **API Key**: Your OpenAI or Anthropic API key
- **Model**: Choose between different AI models
- **Max Context Lines**: Maximum number of code lines to include as context
- **Auto Include Open Files**: Automatically include open files as context

## Development

### Prerequisites

- Node.js 16.x or higher
- VS Code 1.74.0 or higher
- Git

### Setup

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd juvo-extension
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Install webview dependencies** (if needed)
   ```bash
   npm run install:webview
   ```

### Running in Development

#### Option 1: Quick Start (F5)
1. Open the project in VS Code
2. Press `F5` to launch the Extension Development Host
3. The extension will be automatically loaded in the new window

#### Option 2: Manual Build & Run
1. **Build the extension**
   ```bash
   npm run compile        # Compile TypeScript
   npm run build:webview  # Build React webview
   ```

2. **Launch Extension Development Host**
   - Press `F5` in VS Code, or
   - Go to Run and Debug panel (`Ctrl+Shift+D`) and click "Run Extension"

### Development Workflow

#### For Extension Code Changes (TypeScript)
```bash
npm run watch  # Watches and auto-compiles TypeScript files
```
- Make changes to files in `src/`
- TypeScript will auto-compile to `out/`
- Reload the Extension Development Host (`Ctrl+R` in the extension window)

#### For Webview Changes (React)
```bash
npm run dev:webview  # Watches and auto-builds React components
```
- Make changes to files in `src/webview/`
- Webpack will auto-build the webview bundle
- Reload the Extension Development Host to see changes

#### Full Development Setup
Run both watchers simultaneously for complete development:

**Terminal 1:**
```bash
npm run watch
```

**Terminal 2:**
```bash
npm run dev:webview
```

### Testing the Extension

1. **Open Extension Development Host** (F5)
2. **Activate the extension:**
   - Open Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`)
   - Run "Juvo: Open AI Chat"
   - Or click the Juvo icon in the Activity Bar
3. **Configure API Key:**
   - Go to VS Code Settings
   - Search for "Juvo"
   - Add your OpenAI or Anthropic API key

### Project Structure

```
juvo-extension/
├── src/                          # Extension source code
│   ├── extension.ts             # Main extension entry point
│   ├── chatProvider.ts          # Chat provider logic
│   ├── commands/                # VS Code commands
│   ├── services/                # Core services
│   ├── types/                   # TypeScript type definitions
│   └── webview/                 # React webview components
│       ├── components/          # React components
│       ├── styles/              # CSS styles
│       └── index.tsx            # Webview entry point
├── out/                         # Compiled TypeScript output
├── media/                       # Built webview assets
├── package.json                 # Extension manifest
├── tsconfig.json               # TypeScript configuration
└── webpack.config.js           # Webview build configuration
```

### Available Scripts

- `npm run compile` - Compile TypeScript once
- `npm run watch` - Watch and auto-compile TypeScript
- `npm run build:webview` - Build React webview (production)
- `npm run dev:webview` - Build and watch React webview (development)
- `npm run vscode:prepublish` - Full production build

### Debugging

1. **Extension Code**: Use VS Code's built-in debugger (F5)
2. **Webview Code**: 
   - Right-click in the webview → "Inspect Element"
   - Use Chrome DevTools for React debugging

### Common Issues

- **Extension not loading**: Check the Output panel for errors
- **Webview not updating**: Ensure `npm run dev:webview` is running
- **TypeScript errors**: Run `npm run compile` to see compilation errors
- **Missing dependencies**: Run `npm install` and `npm run install:webview`

### Building for Production

To create a production build of the extension:

```bash
npm run vscode:prepublish
```

This will:
1. Compile all TypeScript files
2. Build the React webview in production mode
3. Optimize all assets for distribution

### Packaging the Extension

To package the extension as a `.vsix` file for distribution:

1. **Install vsce** (VS Code Extension Manager):
   ```bash
   npm install -g vsce
   ```

2. **Package the extension**:
   ```bash
   vsce package
   ```

3. **Install the packaged extension**:
   ```bash
   code --install-extension juvo-0.0.1.vsix
   ```

## Commands

- `juvo.openChat`: Opens the Juvo AI chat interface

## Requirements

- VS Code 1.74.0 or higher
- API key for your chosen AI service (OpenAI or Anthropic)

## License

MIT
