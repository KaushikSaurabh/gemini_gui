// Handle shell WebSocket connections
function handleShellConnection(ws) {
  // console.log('🐚 Shell client connected');
  let shellProcess = null;
  
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message);
      // console.log('📨 Shell message received:', data.type);
      
      if (data.type === 'init') {
        // Initialize shell with project path and session info
        const projectPath = data.projectPath || process.cwd();
        const sessionId = data.sessionId;
        const hasSession = data.hasSession;
        
        // First send a welcome message
        const welcomeMsg = hasSession ? 
          `\x1b[36mResuming Gemini session ${sessionId} in: ${projectPath}\x1b[0m\r\n` :
          `\x1b[36mStarting new Gemini session in: ${projectPath}\x1b[0m\r\n`;
        
        ws.send(JSON.stringify({
          type: 'output',
          data: welcomeMsg
        }));
        
        try {
          // Get gemini command from environment or use default
          const geminiPath = process.env.GEMINI_PATH || 'gemini';
          
          // First check if gemini CLI is available
          try {
            execSync(process.platform === 'win32' ? `where ${geminiPath}` : `which ${geminiPath}`, { stdio: 'ignore' });
          } catch (error) {
            // console.error('❌ Gemini CLI not found in PATH or GEMINI_PATH');
            ws.send(JSON.stringify({
              type: 'output',
              data: `\r\n\x1b[31mError: Gemini CLI not found. Please check:\x1b[0m\r\n\x1b[33m1. Install gemini globally: npm install -g @google/generative-ai-cli\x1b[0m\r\n\x1b[33m2. Or set GEMINI_PATH in .env file\x1b[0m\r\n`
            }));
            return;
          }
          
          // Build shell command that changes to project directory first, then runs gemini
          let geminiCommand = geminiPath;
          
          if (hasSession && sessionId) {
            // Try to resume session, but with fallback to new session if it fails
            geminiCommand = `${geminiPath} --resume ${sessionId} || ${geminiPath}`;
          }
          
          // Use cross-platform spawn instead of PTY
          const isWin = process.platform === 'win32';
          const shell = isWin ? 'cmd.exe' : 'bash';
          const shellArgs = isWin ? ['/c', `cd /d "${projectPath}" && ${geminiCommand}`] : ['-c', `cd "${projectPath}" && ${geminiCommand}`];

          shellProcess = spawn(shell, shellArgs, {
            cwd: projectPath,
            env: {
              ...process.env,
              TERM: 'xterm-256color',
              COLORTERM: 'truecolor',
              FORCE_COLOR: '3',
              BROWSER: 'echo "OPEN_URL:"'
            },
            shell: true
          });

          // Handle data output
          const handleData = (data) => {
            if (ws.readyState === ws.OPEN) {
              const dataStr = data.toString();
              let outputData = dataStr;
              
              // Check for various URL opening patterns
              const patterns = [
                /(?:xdg-open|open|start)\s+(https?:\/\/[^\s\x1b\x07]+)/g,
                /OPEN_URL:\s*(https?:\/\/[^\s\x1b\x07]+)/g,
                /Opening\s+(https?:\/\/[^\s\x1b\x07]+)/gi,
                /Visit:\s*(https?:\/\/[^\s\x1b\x07]+)/gi,
                /View at:\s*(https?:\/\/[^\s\x1b\x07]+)/gi,
                /Browse to:\s*(https?:\/\/[^\s\x1b\x07]+)/gi
              ];
              
              patterns.forEach(pattern => {
                let match;
                while ((match = pattern.exec(dataStr)) !== null) {
                  const url = match[1];
                  ws.send(JSON.stringify({
                    type: 'url_open',
                    url: url
                  }));
                  
                  if (pattern.source.includes('OPEN_URL')) {
                    outputData = outputData.replace(match[0], `🌐 Opening in browser: ${url}`);
                  }
                }
              });
              
              ws.send(JSON.stringify({
                type: 'output',
                data: outputData
              }));
            }
          };

          shellProcess.stdout.on('data', handleData);
          shellProcess.stderr.on('data', handleData);

          shellProcess.on('close', (code) => {
            if (ws.readyState === ws.OPEN) {
              ws.send(JSON.stringify({
                type: 'output',
                data: `\r\n\x1b[33mProcess exited with code ${code}\x1b[0m\r\n`
              }));
              ws.send(JSON.stringify({ type: 'exit', code }));
            }
            shellProcess = null;
          });
          
        } catch (spawnError) {
          // console.error('❌ Error spawning process:', spawnError);
          ws.send(JSON.stringify({
            type: 'output',
            data: `\r\n\x1b[31mError: ${spawnError.message}\x1b[0m\r\n`
          }));
        }
        
      } else if (data.type === 'input') {
        if (shellProcess && shellProcess.stdin) {
          try {
            shellProcess.stdin.write(data.data);
          } catch (error) {
            // console.error('Error writing to shell:', error);
          }
        }
      } else if (data.type === 'resize') {
        // Disabled for child_process.spawn
      }
    } catch (error) {
      // console.error('❌ Shell WebSocket error:', error.message);
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({
          type: 'output',
          data: `\r\n\x1b[31mError: ${error.message}\x1b[0m\r\n`
        }));
      }
    }
  });
  
  ws.on('close', () => {
    if (shellProcess) {
      shellProcess.kill();
    }
  });
}
