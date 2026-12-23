"use client";

import StoreProvider from "@/state/redux";
import { Authenticator } from "@aws-amplify/ui-react";
import Auth from "./(auth)/authProvider";
import AiAssistant from "@/components/AiAssistant";

const Providers = ({ children }: { children: React.ReactNode }) => {
  return (
    <StoreProvider>
      <Authenticator.Provider>
        <Auth>
          {children}
          <AiAssistant />
        </Auth>
      </Authenticator.Provider>
    </StoreProvider>
  );
};

export default Providers;