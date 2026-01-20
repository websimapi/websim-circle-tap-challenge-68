import { hsl } from 'd3-color';

export class GameRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.width = 0;
        this.height = 0;
        this.size = 0;
        this.radius = 0;
        this.lineWidth = 0;
        this.devicePixelRatio = window.devicePixelRatio || 1;
        this.trackWidthFactor = 0.1; // Default
    }

    resize(parentWidth, parentHeight, trackWidthFactor) {
        this.trackWidthFactor = trackWidthFactor;
        const minDimension = Math.min(parentWidth, parentHeight);
        const canvasSize = minDimension * 0.9;
        
        this.canvas.style.width = `${canvasSize}px`;
        this.canvas.style.height = `${canvasSize}px`;

        this.size = canvasSize * this.devicePixelRatio;
        this.canvas.width = this.size;
        this.canvas.height = this.size;
        
        this.radius = this.size * 0.4;
        this.lineWidth = this.size * this.trackWidthFactor;
    }

    draw(state) {
        const { 
            colors, 
            currentColorHsl, 
            targetStartAngle, 
            targetSize, 
            failTap, 
            angle, 
            pulseAmount 
        } = state;

        this.ctx.clearRect(0, 0, this.size, this.size);

        if (pulseAmount > 0.1) {
            this._drawVisualizer(pulseAmount, currentColorHsl);
        }

        this.ctx.save();
        this.ctx.translate(this.size / 2, this.size / 2);

        // Draw track
        this.ctx.beginPath();
        this.ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
        this.ctx.strokeStyle = colors.secondary;
        this.ctx.lineWidth = this.lineWidth;
        this.ctx.lineCap = 'butt';
        this.ctx.stroke();

        // Draw target zone
        if (targetSize > 0) {
            this.ctx.beginPath();
            this.ctx.arc(0, 0, this.radius, targetStartAngle, targetStartAngle + targetSize);
            this.ctx.strokeStyle = currentColorHsl.toString();
            this.ctx.lineWidth = this.lineWidth * 0.95;
            this.ctx.lineCap = 'round';
            this.ctx.stroke();
        }

        // Draw fail tap indicator
        if (failTap) {
            this._drawFailTap(failTap, colors);
        }

        // Draw rotating line
        this.ctx.rotate(angle);
        this.ctx.beginPath();
        this.ctx.moveTo(this.radius - this.lineWidth / 2, 0);
        this.ctx.lineTo(this.radius + this.lineWidth / 2, 0);
        this.ctx.strokeStyle = colors.fail;
        this.ctx.lineWidth = this.lineWidth / 2.5;
        this.ctx.lineCap = 'butt';
        this.ctx.stroke();
        
        this.ctx.restore();
    }

    _drawVisualizer(pulseAmount, currentColorHsl) {
        const centerX = this.size / 2;
        const centerY = this.size / 2;
        const outerRadius = this.radius + this.lineWidth / 2;
        const innerRadius = this.radius - this.lineWidth / 2;

        const pulseColor = currentColorHsl.copy({opacity: pulseAmount * 0.3});

        // --- Outer Pulse ---
        const maxOuterPulse = this.lineWidth * 0.8;
        const pulseOuterRadius = outerRadius + (pulseAmount * maxOuterPulse);
        
        const outerGradient = this.ctx.createRadialGradient(centerX, centerY, outerRadius, centerX, centerY, pulseOuterRadius);
        outerGradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
        outerGradient.addColorStop(0.8, pulseColor.toString());
        outerGradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        this.ctx.fillStyle = outerGradient;
        this.ctx.fillRect(0, 0, this.size, this.size);

        // --- Inner Pulse ---
        const maxInnerPulse = innerRadius * 0.7;
        const pulseInnerRadius = innerRadius - (pulseAmount * maxInnerPulse);

        const innerGradient = this.ctx.createRadialGradient(centerX, centerY, pulseInnerRadius, centerX, centerY, innerRadius);
        innerGradient.addColorStop(0, 'rgba(0,0,0,0)');
        innerGradient.addColorStop(0.5, pulseColor.toString());
        innerGradient.addColorStop(1, 'rgba(0,0,0,0)');

        this.ctx.fillStyle = innerGradient;
        this.ctx.fillRect(0, 0, this.size, this.size);
    }

    _drawFailTap(failTap, colors) {
        const age = (performance.now() - failTap.timestamp) / 1000;
        if (age < 3) {
            const opacity = Math.max(0, 1 - (age / 3));
            const failColor = hsl(colors.fail);
            failColor.opacity = opacity;
            const failColorStr = failColor.toString();

            this.ctx.save();
            this.ctx.rotate(failTap.angle);
            
            // Ghost cursor line
            this.ctx.beginPath();
            this.ctx.moveTo(this.radius - this.lineWidth / 2, 0);
            this.ctx.lineTo(this.radius + this.lineWidth / 2, 0);
            this.ctx.strokeStyle = failColorStr;
            this.ctx.lineWidth = this.lineWidth / 2.5;
            this.ctx.lineCap = 'butt';
            this.ctx.stroke();

            // 'X' mark
            const xSize = this.lineWidth * 0.4;
            this.ctx.translate(this.radius, 0);
            this.ctx.beginPath();
            this.ctx.moveTo(-xSize, -xSize);
            this.ctx.lineTo(xSize, xSize);
            this.ctx.moveTo(xSize, -xSize);
            this.ctx.lineTo(-xSize, xSize);
            this.ctx.strokeStyle = failColorStr;
            this.ctx.lineWidth = Math.max(2, this.size * 0.005);
            this.ctx.stroke();

            this.ctx.restore();
        } else {
             // Let logic handler know to clear it, 
             // but renderer shouldn't mutate logic state directly ideally.
             // We'll just not draw it. Logic handles expiry in Game class if strictly needed,
             // or we just trust timestamp here.
        }
    }
}