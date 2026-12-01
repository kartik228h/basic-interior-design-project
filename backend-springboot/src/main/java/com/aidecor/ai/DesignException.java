package com.aidecor.ai;

public class DesignException extends RuntimeException {
    private final int status;
    private final int providerStatus;
    private final String provider;
    private final boolean quotaExceeded;
    private final String retryAt;

    public DesignException(int status, String message, int providerStatus, String provider, boolean quotaExceeded, String retryAt) {
        super(message);
        this.status = status;
        this.providerStatus = providerStatus;
        this.provider = provider;
        this.quotaExceeded = quotaExceeded;
        this.retryAt = retryAt;
    }

    public int status() { return status; }
    public int providerStatus() { return providerStatus; }
    public String provider() { return provider; }
    public boolean quotaExceeded() { return quotaExceeded; }
    public String retryAt() { return retryAt; }
}
