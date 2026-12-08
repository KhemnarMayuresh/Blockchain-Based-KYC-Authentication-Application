import React, { useState, createContext } from 'react';

export const LoginContext = createContext();

export const LoginProvider = (props) => {
    const [loginData, setLoginData] = useState({
        walletAddress: "",
        isConnected: false,
        username: "",
        role: "",
        chainId: 97,
        provider: null,
        signer: null,
        KYCContract: null,
        keyPair: null,
        publicKeyBase64: ""
    });

    return (
        <LoginContext.Provider value={[loginData, setLoginData]}>
            {props.children}
        </LoginContext.Provider>
    );
};
