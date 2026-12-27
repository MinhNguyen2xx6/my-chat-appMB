import React from 'react';
import { Modal } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CallHistoryScreen from '../screens/call/CallHistoryScreen';
import IncomingCallScreen from '../screens/call/IncomingCallScreen';
import VideoCallScreen from '../screens/call/VideoCallScreen';
import ChatDetailScreen from '../screens/chat/ChatDetailScreen';
import ConversationInfoScreen from '../screens/chat/ConversationInfoScreen';
import AddFriendScreen from '../screens/friends/AddFriendScreen';
import CreateGroupScreen from '../screens/friends/CreateGroupScreen';
import FriendRequestsScreen from '../screens/friends/FriendRequestsScreen';
import MainShellScreen from '../screens/main/MainShellScreen';
import AccountSecurityScreen from '../screens/profile/AccountSecurityScreen';
import BackupRestoreScreen from '../screens/profile/BackupRestoreScreen';
import BlockedUsersScreen from '../screens/profile/BlockedUsersScreen';
import EditProfileScreen from '../screens/profile/EditProfileScreen';
import StorageDataScreen from '../screens/profile/StorageDataScreen';
import { useCallStore } from '../store/useCallStore';
import { MainStackParamList } from '../types';

const Stack = createNativeStackNavigator<MainStackParamList>();

export default function MainNavigator() {
  const callStatus = useCallStore((s) => s.status);

  return (
    <>
      <Stack.Navigator
        initialRouteName="MainShell"
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="MainShell" component={MainShellScreen} />
        <Stack.Screen name="ChatDetail" component={ChatDetailScreen} />
        <Stack.Screen
          name="ConversationInfo"
          component={ConversationInfoScreen}
        />
        <Stack.Screen name="FriendRequests" component={FriendRequestsScreen} />
        <Stack.Screen name="AddFriend" component={AddFriendScreen} />
        <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
        <Stack.Screen name="CallHistory" component={CallHistoryScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen
          name="AccountSecurity"
          component={AccountSecurityScreen}
        />
        <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
        <Stack.Screen name="BackupRestore" component={BackupRestoreScreen} />
        <Stack.Screen name="StorageData" component={StorageDataScreen} />
      </Stack.Navigator>

      {/* Global 1-1 Audio/Video Call Overlay */}
      <Modal
        visible={callStatus !== 'idle'}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => useCallStore.getState().endCall()}
      >
        {callStatus === 'ringing' ? <IncomingCallScreen /> : <VideoCallScreen />}
      </Modal>
    </>
  );
}
