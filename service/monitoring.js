import Service from './index.js';

class BaseMonitoringService extends Service {
	async init(injector) {
		await super.init(injector);

		this._initialize();
	}

	check(correlationId, name, status, options, tags, callback) {
	}

	decrement(correlationId, stat, value, sampleRate, tags, callback) {
	}

	distribution(correlationId, stat, value, sampleRate, tags, callback) {
	}

	event(correlationId, title, text, options, tags, callback) {
	}

	gauge(correlationId, stat, value, sampleRate, tags, callback) {
	}

	histogram(correlationId, stat, value, sampleRate, tags, callback) {
	}

	increment(correlationId, stat, value, sampleRate, tags, callback) {
	}

	set(correlationId, stat, value, sampleRate, tags, callback) {
	}

	unique(correlationId, stat, value, sampleRate, tags, callback) {
	}

	_handleCpu(correlationId, process, system) {
		if (process)
			this.gauge(correlationId, 'cpu.process', process);
		if (system)
			this.gauge(correlationId, 'cpu.system', system);
	}

	_handleEventLoop(correlationId, min, max, avg) {
		if (min)
			this.gauge(correlationId, 'eventloop.latency.min', min);
		if (max)
			this.gauge(correlationId, 'eventloop.latency.max', max);
		if (avg)
			this.gauge(correlationId, 'eventloop.latency.avg', avg);
	}

	_handleGC(correlationId, size, used, duration) {
		if (size)
			this.gauge(correlationId, 'gc.size', size);
		if (used)
			this.gauge(correlationId, 'gc.used', used);
		if (duration)
			this.gauge(correlationId, 'gc.duration', duration);
	}

	_handleMemory(correlationId, privateProcess, physical, virtual, physical_used, total) {
		if (privateProcess)
			this.gauge(correlationId, 'memory.process.private', privateProcess);
		if (physical)
			this.gauge(correlationId, 'memory.process.physical', physical);
		if (virtual)
			this.gauge(correlationId, 'memory.process.virtual', virtual);
		if (physical_used)
			this.gauge(correlationId, 'memory.system.used', physical_used);
		if (total)
			this.gauge(correlationId, 'memory.system.total', total);
	}

	_initialize() {
	}
}

export default BaseMonitoringService;
