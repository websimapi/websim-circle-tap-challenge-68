import { hsl } from 'd3-color';
import { getHslStringForLevel, isAngleInArc, getComputedColors } from './utils.js';
import { initAudio, playSuccess, playFail, playStart, getAudioData } from './audio.js';
import { difficulties } from './game-config.js';
import { GameRenderer } from './game-renderer.js';

// removed const difficulties = { ... }

// A simplified interface to the LocalStorageSync class in leaderboard.js
const localScoreManager = {
    addScore: (gameData) => {
        try {
            const key = 'circleTapPendingScores';
            const pendingScores = JSON.parse(localStorage.getItem(key)) || [];
            if (!pendingScores.some(s => s.timestamp === gameData.timestamp)) {
                pendingScores.push(gameData);
                localStorage.setItem(key, JSON.stringify(pendingScores));
            }
        } catch (e) {
            console.error("Failed to save score locally:", e);
        }
    }
};

export class Game {
    constructor(canvas) {
        this.colors = getComputedColors();
        this.renderer = new GameRenderer(canvas);
        
        // removed this.ctx, this.devicePixelRatio, this.size, this.radius, this.lineWidth
        // All drawing state moved to GameRenderer

        // Game state
        this.gameState = 'start';
        this.score = 0;
        this.angle = -Math.PI / 2;
        this.direction = 1;
        this.speed = 0;
        this.targetStartAngle = 0;
        this.targetSize = 0;
        this.lastFrameTime = 0;
        this.animationFrameId = null;
        this.currentDifficulty = 'easy';
        this.replayFrames = [];
        this.replayConfig = {};
        this.level = 0;
        this.tapsThisLevel = 0;
        this.tapsForNextLevel = 1;
        this.currentColorHsl = hsl(getHslStringForLevel(1));
        this.targetColorHsl = hsl(getHslStringForLevel(1));
        this.lastGameData = {};
        this.failTap = null;

        this.onGameOver = null;
        this.onScoreUpdate = null;
        this.onLevelUp = null;
        
        // VS Mode props
        this.mode = 'standard'; // 'standard', 'zen', 'vs'
        this.health = 300;
        this.maxHealth = 300;
        this.opponentLevel = 1;
        this.vsManagerUpdate = null; // Callback

        // Start idle animation loop
        this.lastFrameTime = performance.now();
        this.gameLoop(this.lastFrameTime);
    }

    setMode(mode) {
        this.mode = mode;
        if (mode === 'zen') {
             this.gameState = 'playing'; // Auto start for zen
             this.currentDifficulty = 'easy';
             this.level = 1;
             this.generateNewTarget();
             this.currentColorHsl = hsl(getHslStringForLevel(1));
             this.targetColorHsl = hsl(getHslStringForLevel(1));
        }
    }

    setOpponentLevel(level) {
        this.opponentLevel = level;
    }

    setDifficulty(difficulty) {
        this.currentDifficulty = difficulty;
        this.targetSize = difficulties[difficulty].size;
        this.speed = difficulties[difficulty].speed;
        this.resizeCanvas();
        // Generate a random target for visual flair in menu
        if (this.gameState === 'start') {
            this.generateNewTarget();
        }
    }

    resizeCanvas() {
        const parent = this.renderer.canvas.parentElement;
        this.renderer.resize(
            parent.offsetWidth, 
            parent.offsetHeight, 
            difficulties[this.currentDifficulty].trackWidthFactor
        );
        
        if (this.gameState !== 'playing') {
            this.draw();
        }
    }

    generateNewTarget() {
        this.targetStartAngle = Math.random() * Math.PI * 2;
    }

    start(difficulty, opponentInfo = null) {
        this.currentDifficulty = difficulty;
        this.resizeCanvas();

        initAudio();
        playStart();
        
        const settings = difficulties[difficulty];
        this.speed = settings.speed;
        this.targetSize = settings.size;

        this.score = 0;
        this.angle = -Math.PI / 2;
        this.direction = 1;

        this.level = 1; 
        this.tapsThisLevel = 0;
        this.tapsForNextLevel = 1;
        this.failTap = null;
        
        this.currentColorHsl = hsl(getHslStringForLevel(1));
        this.targetColorHsl = hsl(getHslStringForLevel(1));

        // VS specific reset
        if (this.mode === 'vs') {
            this.health = 300;
            this.opponentLevel = 1;
        }

        this.generateNewTarget();
        
        this.gameState = 'playing';
        this.replayFrames = [];
        this.replayConfig = {
            difficulty: this.currentDifficulty,
            difficulties,
            colors: this.colors,
            mode: this.mode,
            opponent: opponentInfo
        };
        
        if (this.onScoreUpdate) this.onScoreUpdate(this.score);
        if (this.onLevelUp) this.onLevelUp(this.level, true); 
    }

    gameOver(message = null, result = null, opponentName = null) {
        playFail();
        this.gameState = 'gameover';
        
        this.replayFrames.push({
            angle: this.angle,
            targetStartAngle: this.targetStartAngle,
            targetSize: this.targetSize,
            score: this.score,
            level: this.level, 
            targetColor: this.currentColorHsl.toString(),
            success: false,
            timestamp: performance.now(),
            opponent: this.opponentState ? {...this.opponentState} : null
        });

        this.lastGameData = {
            score: this.score,
            level: this.level,
            difficulty: this.currentDifficulty,
            mode: this.mode,
            replayData: {
                frames: this.replayFrames,
                config: this.replayConfig,
            },
            timestamp: new Date().toISOString(),
            // VS extras
            result: result,
            opponent: opponentName
        };

        // Save to local storage immediately, just in case (only standard mode)
        if (this.mode === 'standard') {
            localScoreManager.addScore(this.lastGameData);
        }

        if (this.onGameOver) this.onGameOver(this.lastGameData);
    }

    // removed drawVisualizer(pulseAmount) {} - moved to game-renderer.js
    
    draw(pulseAmount = 0) {
        // Clear expired failTap
        if (this.failTap) {
            const age = (performance.now() - this.failTap.timestamp) / 1000;
            if (age >= 3) {
                this.failTap = null;
            }
        }

        const state = {
            colors: this.colors,
            currentColorHsl: this.currentColorHsl,
            targetStartAngle: this.targetStartAngle,
            targetSize: this.targetSize,
            failTap: this.failTap,
            angle: this.angle,
            pulseAmount: pulseAmount
        };

        this.renderer.draw(state);
    }
    
    // removed old draw() implementation - replaced by delegation above

    gameLoop(currentTime) {
        const deltaTime = (currentTime - this.lastFrameTime) / 1000;
        this.lastFrameTime = currentTime;

        // Smooth color interpolation
        const lerpFactor = Math.min(deltaTime * 2.5, 1);
        this.currentColorHsl.h += (this.targetColorHsl.h - this.currentColorHsl.h) * lerpFactor;
        this.currentColorHsl.s += (this.targetColorHsl.s - this.currentColorHsl.s) * lerpFactor;
        this.currentColorHsl.l += (this.targetColorHsl.l - this.currentColorHsl.l) * lerpFactor;
        this.currentColorHsl.opacity += (this.targetColorHsl.opacity - this.currentColorHsl.opacity) * lerpFactor;

        // Audio Analysis
        const audioData = getAudioData();
        let pulseAmount = 0;
        if (audioData) {
            let bass = 0;
            for (let i = 0; i < 5; i++) {
                bass += audioData[i];
            }
            bass /= 5;
            pulseAmount = (bass / 255);
        }

        if (this.gameState === 'playing') {
            this.angle += this.speed * this.direction * deltaTime;
            
            // VS Logic: Drain
            if (this.mode === 'vs') {
                const DRAIN_RATE_BASE = 10;
                
                // If I am ahead, drain opponent (logic handled mostly by them, but I regenerate)
                if (this.level > this.opponentLevel) {
                     this.health = Math.min(this.maxHealth, this.health + (DRAIN_RATE_BASE / 2) * deltaTime);
                } 
                
                // If opponent is ahead, I drain
                if (this.opponentLevel > this.level) {
                    const diff = this.opponentLevel - this.level;
                    const drain = DRAIN_RATE_BASE * diff * deltaTime;
                    this.health = Math.max(0, this.health - drain);
                }

                if (this.vsManagerUpdate) this.vsManagerUpdate(deltaTime);
            }

            this.replayFrames.push({
                angle: this.angle,
                targetStartAngle: this.targetStartAngle,
                targetSize: this.targetSize,
                score: this.score,
                level: this.level,
                targetColor: this.currentColorHsl.toString(),
                timestamp: currentTime,
                pulseAmount: pulseAmount, // Store pulse for replay
                opponent: this.opponentState ? {...this.opponentState} : null
            });
        } else if (this.gameState === 'start' || this.gameState === 'gameover') {
            // Idle spin
            const idleSpeed = difficulties[this.currentDifficulty].speed;
            this.angle += idleSpeed * deltaTime;
        }

        this.draw(pulseAmount);
        this.animationFrameId = requestAnimationFrame((t) => this.gameLoop(t));
    }

    handleTap() {
        if (this.gameState !== 'playing') return;
        
        const angleTolerance = Math.atan2(this.renderer.lineWidth / 2.5, this.renderer.radius);
        const inZone = isAngleInArc(this.angle, this.targetStartAngle - angleTolerance, this.targetSize + 2 * angleTolerance);

        if (inZone) {
            playSuccess();
            this.score++;
            
            this.tapsThisLevel++;
            if (this.tapsThisLevel >= this.tapsForNextLevel) {
                this.levelUp();
            }

            this.direction *= -1;
            this.speed *= 1.04;

            const lastFrame = this.replayFrames[this.replayFrames.length - 1];
            if (lastFrame) {
                lastFrame.success = true;
                lastFrame.newTarget = {
                    start: this.targetStartAngle,
                    size: difficulties[this.currentDifficulty].size
                };
            }

            this.generateNewTarget();
            
            if (this.onScoreUpdate) this.onScoreUpdate(this.score);
        } else {
            this.failTap = {
                angle: this.angle,
                timestamp: performance.now()
            };

            if (this.mode === 'standard') {
                this.gameOver();
            } else if (this.mode === 'zen') {
                playFail();
                // Zen penalty: reduced score, drop level
                this.score = Math.max(0, this.score - 5);

                // Reduce speed to help recover (clamped to base speed)
                this.speed = Math.max(difficulties[this.currentDifficulty].speed, this.speed / 1.1);

                if (this.level > 1) {
                    this.level--;
                    this.tapsThisLevel = 0;
                    this.tapsForNextLevel = this.level;
                    this.targetColorHsl = hsl(getHslStringForLevel(this.level));
                    if (this.onLevelUp) this.onLevelUp(this.level);
                }
                this.generateNewTarget();
                if (this.onScoreUpdate) this.onScoreUpdate(this.score);
            } else if (this.mode === 'vs') {
                playFail();
                // Lose 1 full heart
                this.health = Math.max(0, this.health - 100);
                this.generateNewTarget();
            }
        }
    }

    levelUp() {
        this.targetColorHsl = hsl(getHslStringForLevel(this.level + 1));
        
        this.level++;
        this.tapsThisLevel = 0;
        this.tapsForNextLevel = this.level;

        if (this.onLevelUp) this.onLevelUp(this.level);
    }

    reset() {
        this.gameState = 'start';
        this.score = 0;
        this.level = 1;
        this.tapsThisLevel = 0;
        this.tapsForNextLevel = 1;
        this.failTap = null;
        this.currentColorHsl = hsl(getHslStringForLevel(1));
        
        // Update visual state for idle mode
        this.setDifficulty(this.currentDifficulty);
        this.angle = -Math.PI / 2;
        
        // Ensure loop is running
        if (!this.animationFrameId) {
            this.lastFrameTime = performance.now();
            this.gameLoop(this.lastFrameTime);
        }
    }
}